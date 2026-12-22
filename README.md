# Somewhere Like Home

Imagine RIT project exploring sound, autobiographical memory, and familiarity with places. The prototype combines a personalized sound postcard with interactive, historical 2.5D photographs.

## Try the prototype

Open `demo.html` in Chrome, Edge, or Firefox. This portable build embeds the processed media and all application code, so it can be shared with a teammate as one file.

1. Select **Begin** on the welcome screen.
2. Click a sound tile to preview it, then click **Select**. Three selections automatically create a 30-second postcard. **Rearrange** creates a fresh take with the same recordings. Optional mix details provide a visual timeline, the Quiet, Layered and Changing styles, and WAV export.
3. Select **Continue** and choose a city and decade with the arrow buttons. The current archive scenes cover early twentieth-century Rochester and Prishtina. Other city/decade choices show a preparation screen until their reconstructions are available.
4. In the existing gallery, drag a scene, use the arrow keys and zoom, or switch to the archival photograph while listening to the postcard. Leave an optional reflection, saved locally on your device.

The first three screens follow the supplied Canva layouts. Their background images were recreated from the design exports and the bundled typefaces are Dancing Script and DM Sans. The original 20 sound tiles are joined by two additional recordings available through **More sounds**.

Three ready-made listening examples using rain, birdsong, and bells are included in `examples/`.

## Project structure

```text
somewhere-like-home/
├── frontend/                      # Editable application
│   ├── index.html                 # Main application layout
│   ├── css/
│   │   ├── styles.css             # Gallery and shared components
│   │   └── experience.css         # Canva-inspired visitor screens and responsive layouts
│   ├── js/
│   │   ├── app.js                 # Application state and visitor flow
│   │   ├── audio/
│   │   │   ├── arrangement.js     # Sound selection, scheduling, DSP, WAV encoding
│   │   │   └── mixer.js           # Web Audio playback, preview, pause, volume
│   │   └── gallery/
│   │       └── gallery.js         # WebGL depth-based rendering and camera controls
│   └── assets/
│       ├── ui/                    # Full-screen background artwork
│       ├── fonts/                 # Local typefaces and their licenses
│       ├── sounds/                # Processed PCM WAVs used by the app
│       ├── images/
│       │   ├── archival/          # Display photographs
│       │   └── depth/             # AI-estimated depth maps
│       └── catalog.js             # Generated media metadata and audio analysis
├── pipeline/
│   ├── download_assets.py         # Downloads the reference media and model weights
│   └── prepare_assets.py          # Audio preparation, YAMNet and Depth Anything
├── data/
│   ├── manifest.json              # Editable list of sounds, scenes, credits
│   ├── raw/
│   │   ├── audio/                  # Original recordings, local only
│   │   └── photos/                 # Original photographs, local only
│   ├── models/                     # Pretrained weights, local only
│   └── credits/                    # Source licensing information
├── scripts/
│   ├── make_portable.py            # Builds the shareable HTML demo
│   └── make_examples.cjs           # Produces three WAV examples using the app engine
├── tests/
│   └── arrangement.test.cjs        # Planner and renderer checks
├── examples/                       # Three 30-second sample mixes
├── .venv/                          # Local Python virtual environment (ignored by Git)
├── .gitignore
├── requirements.txt               # Python AI and processing dependencies
├── package.json                   # Development/test/build commands
├── index.html                     # Compatibility entry point
├── demo.html                      # Generated, shareable prototype
└── README.md
```

## Development environment

The interface uses HTML, CSS, and JavaScript. Python is used for asset preparation and pretrained model inference. Node.js (20 or newer) runs development scripts and tests. Python 3.13 is the tested version for the preprocessing pipeline.

Open the `somewhere-like-home` folder in your editor. From PowerShell in that folder, create and install the Python environment on a new machine:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

For the app itself, the processed assets are already present. No JavaScript packages need to be installed.

```powershell
npm run dev
```

Open `http://127.0.0.1:8765/`. The source files can be edited and the page refreshed. Use these commands from the project root:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local frontend server |
| `npm test` | Verify the sound planner and renderer |
| `npm run examples` | Generate the three comparison WAVs |
| `npm run build` | Rebuild `demo.html` from the source application |

## Add photographs or sound recordings

Put raw audio files into `data/raw/audio/` and raw photographs into `data/raw/photos/`. Add or update their entries in `data/manifest.json`. Each sound has a filename, display name, description, `bed` or `event` mode, and source credit. Each scene has a filename, city, title, era, description, and credit. The asset pipeline produces the frontend WAVs, photographs, depth maps and `catalog.js` from that manifest. The `soundSlots` list in `frontend/js/app.js` defines the main grid's order and label, and additional recordings are listed under More sounds.

To retrieve the demo's reference media and model weights on another machine, or regenerate the media after editing the manifest:

```powershell
.\.venv\Scripts\python.exe pipeline/download_assets.py
.\.venv\Scripts\python.exe pipeline/prepare_assets.py
npm run examples
npm run build
```

The original reference photos, recordings and models are currently present in the local `data/` folders. Git excludes the raw source media, model weights, virtual environment and package caches. Keep source/rights information in the manifest and `data/credits/`. The small processed assets and portable demo are included so a collaborator can run the frontend immediately.

## Technical architecture

### Audio pipeline

Python runs YAMNet on each recording and extracts its label confidence over time, RMS envelope and spectral energy. `arrangement.js` uses those AI-derived features to choose excerpts and evaluate many seeded schedules. Each schedule has variable durations, timing, overlapping events, fading ambience passages and changing pan. The renderer mixes all samples into a 30-second, stereo buffer. `mixer.js` plays and exports that buffer through the visitor interface. The example generation script uses the exact same planner and renderer as the app.

### Gallery pipeline

Python runs Depth Anything V2 Small against each source photograph and saves the relative depth map. `gallery.js` uses WebGL to map the photograph to a subdivided mesh and translate the viewpoint. The current photographs are early twentieth-century examples. Luke's chosen scenes can be added through the asset manifest as they are collected.

The gallery and sound engine are separate from application navigation, so future fullscreen desktop and VR interfaces can build on the existing media and algorithms.

## Credits

The app's Sources & method dialog lists the models and media attributions. The reference audio includes Creative Commons and public domain recordings, including selections from ESC-50 for this noncommercial educational prototype. See `data/manifest.json` and `data/credits/ESC-LICENSE.txt` for the underlying source information.
