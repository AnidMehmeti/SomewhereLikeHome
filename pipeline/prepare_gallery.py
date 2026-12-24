"""Prepare the gallery independently of the audio pipeline."""

import argparse
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[1]
# Polygon guides follow visible boundaries on each reference scan and scale
# with the scan's resolution. The assigned colors are interpretive.
RIVER_SKY = [
    (0, 0), (1024, 0), (1024, 111), (968, 113), (894, 154), (893, 267),
    (856, 267), (826, 272), (815, 266), (792, 273), (735, 271), (724, 260),
    (720, 276), (620, 280), (587, 278), (586, 260), (572, 259), (570, 276),
    (546, 277), (513, 287), (495, 277), (485, 268), (462, 246), (447, 253),
    (406, 253), (380, 244), (380, 223), (370, 222), (366, 248), (348, 249),
    (348, 235), (333, 237), (328, 247), (307, 245), (302, 252), (281, 251),
    (282, 172), (255, 171), (259, 203), (224, 193), (198, 175), (67, 181),
    (64, 106), (27, 105), (27, 185), (0, 191),
]
RIVER_WATER = [
    (0, 515), (91, 500), (181, 481), (245, 467), (319, 449), (379, 445),
    (455, 427), (481, 427), (542, 422), (632, 421), (711, 425), (800, 425),
    (880, 428), (937, 442), (1024, 460), (1024, 820), (0, 820),
]
RIVER_STONE = [
    (0, 455), (73, 441), (143, 432), (225, 412), (238, 470),
    (182, 483), (91, 502), (0, 517),
]

PALE_SKY = (-33, 2, 34)
NEUTRAL_STONE = (8, 1, -14)
TREE_SHADE = (-7, 7, -15)
COLOR_GUIDES = {
    "rochester-river": ((1024, 820), (24, -4, -26), [
        (RIVER_STONE, NEUTRAL_STONE), (RIVER_SKY, PALE_SKY), (RIVER_WATER, (-20, 6, 12)),
    ]),
    "rochester-kodak": ((1024, 812), (20, -3, -21), [
        ([(32, 542), (117, 552), (204, 575), (342, 601), (488, 620), (712, 641),
          (999, 704), (1024, 812), (0, 812)], (7, 0, -6)),
        ([(341, 477), (694, 452), (693, 655), (343, 596)], NEUTRAL_STONE),
        ([(690, 136), (732, 153), (733, 190), (725, 189), (728, 409),
          (697, 425), (695, 450), (459, 467), (455, 268), (447, 251)], (14, 1, -18)),
        ([(0, 0), (1024, 0), (1024, 293), (978, 279), (951, 257), (924, 264),
          (737, 166), (707, 142), (722, 131), (691, 116), (443, 251), (459, 270),
          (460, 338), (385, 325), (385, 304), (373, 296), (350, 301), (346, 327),
          (305, 324), (173, 395), (174, 420), (157, 418), (154, 429), (127, 423),
          (97, 441), (97, 476), (65, 476), (65, 464), (59, 463), (55, 476),
          (35, 484), (27, 504), (0, 504)], PALE_SKY),
    ]),
    "prishtina-bazaar": ((960, 568), (12, -1, -13), [
        ([(0, 398), (64, 385), (129, 411), (200, 398), (220, 416), (290, 420),
          (340, 403), (371, 412), (420, 395), (454, 412), (481, 439), (468, 452),
          (413, 442), (374, 465), (319, 459), (274, 448), (202, 447), (134, 458),
          (68, 476), (0, 477)], NEUTRAL_STONE),
        ([(248, 442), (279, 416), (303, 423), (328, 443), (316, 473), (279, 482),
          (249, 471), (236, 459)], TREE_SHADE),
        ([(505, 289), (514, 249), (529, 221), (549, 217), (566, 189), (586, 207),
          (594, 246), (581, 280), (567, 316), (543, 321)], TREE_SHADE),
        ([(172, 256), (187, 241), (200, 234), (224, 245), (245, 264), (232, 287),
          (204, 299), (177, 283)], TREE_SHADE),
        ([(342, 245), (369, 244), (393, 257), (430, 264), (452, 276), (465, 295),
          (430, 326), (402, 315), (365, 296), (324, 278)], TREE_SHADE),
    ]),
    "prishtina-street": ((330, 239), (17, -2, -18), [
        ([(0, 171), (86, 155), (134, 149), (182, 149), (228, 163), (330, 191),
          (330, 239), (0, 239)], (6, 1, -8)),
        ([(61, 110), (83, 95), (126, 91), (131, 109), (125, 152), (63, 160)], NEUTRAL_STONE),
        ([(143, 125), (186, 114), (213, 111), (229, 115), (244, 115), (273, 110),
          (294, 114), (330, 108), (330, 178), (285, 172), (236, 155), (190, 147),
          (147, 147)], NEUTRAL_STONE),
        ([(0, 78), (11, 64), (18, 68), (19, 83), (28, 73), (35, 69), (44, 80),
          (48, 116), (33, 131), (11, 117), (0, 113)], TREE_SHADE),
        ([(0, 0), (330, 0), (330, 114), (261, 117), (178, 126), (139, 131),
          (79, 127), (0, 119)], PALE_SKY),
    ]),
}


def mask(size, reference, points):
    sx, sy = (n / ref for n, ref in zip(size, reference))
    layer = Image.new("L", size)
    ImageDraw.Draw(layer).polygon([(round(x * sx), round(y * sy)) for x, y in points], fill=255)
    soften = max(.75, size[0] / 550)
    return np.asarray(layer.filter(ImageFilter.GaussianBlur(soften)), dtype=np.float32)[..., None] / 255


def colorize(image, scene_id, crop, depth=None):
    reference, base, layers = COLOR_GUIDES[scene_id]
    size = image.size
    gray = np.asarray(image.convert("L"), dtype=np.float32)[..., None]
    sky_confidence = None
    if depth is not None:
        inverse_depth = np.asarray(depth.convert("L"), dtype=np.float32)[..., None]
        # On these three scans, the depth model separates almost-black sky
        # from trees, poles, and roofs. Restrict that clue to the sky guide;
        # low relative depth alone does not make a pixel sky.
        sky_confidence = ((18 - inverse_depth) / 14).clip(0, 1)
    # Keep the source luminance (lettering, masonry and reflections); vary
    # chroma by material, tapering it near black and white to avoid clipping.
    offsets = np.full((*gray.shape[:2], 3), base, dtype=np.float32)
    for guide, tint in layers:
        opacity = mask(size, reference, guide)
        if tint == PALE_SKY and sky_confidence is not None:
            opacity *= sky_confidence
        if tint == TREE_SHADE:
            # The coarse tree guides also run over a few sunlit roofs and paths.
            opacity *= ((155 - gray) / 65).clip(0, 1)
        offsets = offsets * (1 - opacity) + np.asarray(tint, dtype=np.float32) * opacity
    offsets -= (offsets @ np.array([.299, .587, .114], dtype=np.float32))[..., None]
    headroom = np.minimum(gray / 68, (255 - gray) / 47).clip(0, 1)
    pixels = np.rint((gray + offsets * headroom).clip(0, 255)).astype(np.uint8)
    bounds = tuple(round(value * size[index % 2]) for index, value in enumerate(crop))
    return Image.fromarray(pixels).crop(bounds)



def load_depth_model(model):
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = min(6, os.cpu_count() or 1)
    return ort.InferenceSession(str(model), sess_options=options, providers=["CPUExecutionProvider"])


def estimate_depth(image, session):
    factor = 518 / max(image.size)
    network_size = tuple(max(14, round(side * factor / 14) * 14) for side in image.size)
    pixels = np.asarray(image.resize(network_size, Image.Resampling.BICUBIC), dtype=np.float32) / 255
    pixels = (pixels - np.array([.485, .456, .406], dtype=np.float32)) / np.array([.229, .224, .225], dtype=np.float32)
    depth = session.run(None, {session.get_inputs()[0].name: pixels.transpose(2, 0, 1)[None].copy()})[0].squeeze()
    near, far = np.percentile(depth, [98, 2])
    depth = np.clip((depth - far) / max(1e-6, near - far), 0, 1)
    return Image.fromarray(np.round(depth * 255).astype(np.uint8)).resize(image.size, Image.Resampling.BILINEAR)


def prepare_scene(scene, assets, raw_photos=None, model=None):
    scene_id = scene["id"]
    # Photo-only entries need a single browser image and a compact depth map.
    study = scene.get("reconstruction")
    original_path = assets / "images" / "archival" / (scene_id + (".jpg" if study else ".webp"))
    depth_path = assets / "images" / "depth" / (scene_id + ("-depth.png" if study else "-depth.webp"))
    if model is not None:
        with Image.open(raw_photos / scene["filename"]) as source:
            source.draft("RGB", (1700, 1280))
            original = ImageOps.exif_transpose(source).convert("RGB")
        original.thumbnail((1440, 1080) if study else (1680, 1260))
        depth = estimate_depth(original, model)
        original_path.parent.mkdir(parents=True, exist_ok=True)
        depth_path.parent.mkdir(parents=True, exist_ok=True)
        original.save(original_path, quality=93 if study else 86)
        depth.save(depth_path, quality=90)

    with Image.open(original_path) as image, Image.open(depth_path) as depth:
        if image.size != depth.size:
            raise ValueError(f"{scene_id}: the scan and depth map must have matching dimensions")
        width, height = image.size
        prepare_reconstruction(scene, assets, image, depth)
    entry = {key: value for key, value in scene.items() if key not in {"filename", "download"}}
    return {
        **entry,
        "image": original_path.relative_to(assets.parent).as_posix(),
        "depth": depth_path.relative_to(assets.parent).as_posix(),
        "width": width,
        "height": height,
    }


def prepare_reconstruction(scene, assets, image, depth):
    recipe = scene.get("reconstruction")
    if not recipe:
        return
    output = assets.parent / recipe["image"]
    study = colorize(image, scene["id"], recipe["crop"], depth)
    output.parent.mkdir(parents=True, exist_ok=True)
    study.save(output, quality=93, subsampling=0)
    print(f"Color study: {output.name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scene", action="append", help="Prepare just this scene ID (repeatable)")
    parser.add_argument("--from-raw", action="store_true", help="Also regenerate the archive JPEGs and Depth Anything maps")
    args = parser.parse_args()
    manifest = json.loads((ROOT / "data" / "manifest.json").read_text(encoding="utf-8"))
    scenes = manifest["scenes"]
    ids = {scene["id"] for scene in scenes}
    if args.scene and (unknown := set(args.scene) - ids):
        parser.error(f"unknown scene IDs: {', '.join(sorted(unknown))}")

    assets = ROOT / "frontend" / "assets"
    catalog_path = assets / "catalog.js"
    prefix = "window.HOME_CATALOG = "
    catalog = json.loads(catalog_path.read_text(encoding="utf-8").removeprefix(prefix).rstrip().removesuffix(";"))
    session = load_depth_model(ROOT / "data" / "models" / "depth.onnx") if args.from_raw else None
    previous = {scene["id"]: scene for scene in catalog["scenes"]}
    catalog["scenes"] = [
        prepare_scene(scene, assets, ROOT / "data" / "raw" / "photos", session)
        if not args.scene or scene["id"] in args.scene
        else previous[scene["id"]]
        for scene in scenes if not args.scene or scene["id"] in args.scene or scene["id"] in previous
    ]
    catalog_path.write_text(prefix + json.dumps(catalog, indent=2, ensure_ascii=False) + ";\n", encoding="utf-8")


if __name__ == "__main__":
    main()
