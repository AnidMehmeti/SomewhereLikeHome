import json
import unittest
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from PIL import Image

from pipeline.prepare_gallery import colorize, estimate_depth

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / "frontend"
SCENE_ID = "rochester-river"


class GalleryAssetTests(unittest.TestCase):
    def setUp(self):
        manifest = json.loads((ROOT / "data" / "manifest.json").read_text(encoding="utf-8"))
        self.scenes = manifest["scenes"]

    def test_color_guide_changes_chroma_without_washing_out_details(self):
        gray = Image.new("L", (1024, 820), 128)
        image = colorize(gray, SCENE_ID, [0, 0, 1, 1])
        sky = image.getpixel((500, 140))
        wall = image.getpixel((140, 280))
        water = image.getpixel((500, 650))
        self.assertGreater(sky[2], sky[0])
        self.assertGreater(wall[0], wall[2])
        self.assertGreater(water[1], water[0])
        luminance = image.convert("L")
        for sample in [(500, 140), (140, 280), (500, 650)]:
            self.assertAlmostEqual(luminance.getpixel(sample), 128, delta=1)

    def test_sky_guide_does_not_tint_nearer_objects_as_sky(self):
        size = (330, 239)
        gray = Image.new("L", size, 140)
        far = colorize(gray, "prishtina-street", [0, 0, 1, 1], Image.new("L", size, 0))
        near = colorize(gray, "prishtina-street", [0, 0, 1, 1], Image.new("L", size, 60))
        self.assertGreater(far.getpixel((150, 45))[2], far.getpixel((150, 45))[0])
        self.assertLess(near.getpixel((150, 45))[2], near.getpixel((150, 45))[0])

    def test_catalog_and_cropped_asset_match_the_source_recipe(self):
        catalog_text = (FRONTEND / "assets" / "catalog.js").read_text(encoding="utf-8")
        scenes = json.loads(catalog_text.removeprefix("window.HOME_CATALOG = ").strip().removesuffix(";"))["scenes"]
        self.assertEqual([item["id"] for item in self.scenes], [item["id"] for item in scenes])
        for expected, scene in zip(self.scenes, scenes):
            with self.subTest(scene=scene["id"]):
                for field in ("city", "title", "date", "description", "source", "credit", "soundTags", "ambientTags"):
                    self.assertEqual(scene[field], expected[field])
                self.assertTrue(scene["credit"].strip())
                self.assertEqual(scene.get("licenseUrl"), expected.get("licenseUrl"))
                if "reconstruction" not in expected:
                    self.assertNotIn("reconstruction", scene)
                    with Image.open(FRONTEND / scene["image"]) as original, Image.open(FRONTEND / scene["depth"]) as depth:
                        self.assertEqual(original.size, depth.size)
                        self.assertEqual(original.size, (scene["width"], scene["height"]))
                        lo, hi = depth.convert("L").getextrema()
                        self.assertGreater(hi - lo, 90)
                    continue
                recipe = expected["reconstruction"]
                self.assertEqual(recipe, scene["reconstruction"])
                with (
                    Image.open(FRONTEND / scene["image"]) as original,
                    Image.open(FRONTEND / scene["depth"]) as depth,
                    Image.open(FRONTEND / recipe["image"]) as built,
                ):
                    self.assertEqual(original.size, depth.size)
                    self.assertEqual(original.size, (scene["width"], scene["height"]))
                    generated = colorize(original, scene["id"], recipe["crop"], depth)
                    self.assertEqual(built.size, generated.size)
                    if recipe["crop"] != [0, 0, 1, 1]:
                        self.assertLess(built.width, original.width)
                        self.assertLess(built.height, original.height)
                    self.assertNotEqual(built.tobytes(), built.convert("L").convert("RGB").tobytes())
                    center = (built.width // 2, built.height // 2)
                    for actual, reference in zip(built.getpixel(center), generated.getpixel(center)):
                        self.assertAlmostEqual(actual, reference, delta=8)

    def test_depth_pipeline_accepts_a_model_session_and_restores_photo_size(self):
        test = self

        class FakeDepth:
            def get_inputs(self):
                return [SimpleNamespace(name="image")]

            def run(self, outputs, inputs):
                test.assertIsNone(outputs)
                tensor = inputs["image"]
                test.assertEqual(tensor.shape, (1, 3, 252, 518))
                test.assertEqual(tensor.dtype, np.float32)
                return [np.linspace(0, 1, 16, dtype=np.float32).reshape(1, 4, 4)]

        output = estimate_depth(Image.new("RGB", (192, 94), (128, 128, 128)), FakeDepth())
        self.assertEqual(output.size, (192, 94))
        self.assertEqual(output.getextrema(), (0, 255))


if __name__ == "__main__":
    unittest.main()
