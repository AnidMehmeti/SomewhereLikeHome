# Local source assets and AI models

`raw/photos/` stores original photographs and `raw/audio/` stores source recordings. Keep unmodified source material here so we can regenerate the processed assets. `models/` contains the Depth Anything ONNX model and the YAMNet TFLite model. These three directories are excluded from Git because they can be downloaded or provided separately.

`credits/` contains source licensing information. Individual media credits and metadata are maintained in `manifest.json` and embedded in the application's generated catalog.

Run `npm run assets:download` to retrieve the reference files, then `npm run assets:prepare` to generate the frontend's assets. Select and document the rights and provenance for any new recordings or images before adding them to the preprocessing manifest.
