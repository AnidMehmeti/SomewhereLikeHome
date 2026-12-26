# Somewhere Like Home

Imagine RIT project exploring sound, autobiographical memory, and familiarity with places. The prototype combines a personalized sound postcard with interactive, historical 2.5D photographs.

## Try the prototype

For GitHub Pages, publish the root of main and share the project URL. Both entry points use the same frontend. Run `npm run build` after changing the frontend or catalog to refresh asset URLs and the portable build.

Open `demo.html` in Chrome, Edge, or Firefox. This portable build embeds the processed media and all application code, so it can be shared with a teammate as one file.

1. Select **Begin** on the welcome screen.
2. Click a sound tile to preview it, then click **Select**. Three selections automatically create a 30-second postcard. **Rearrange** creates a fresh take with the same recordings. Optional mix details provide a visual timeline, the Quiet, Layered and Changing styles, and WAV export.
3. Select **Continue** and choose a city and decade. **RIT campus cities** opens a photo picker for Rochester, Prishtina, Dubai, Zagreb, and Dubrovnik. **All eras** considers photos from every decade in that city. **Preview** shows up to five photos matched to the three sounds. Choose **Try other sounds**, replace one or more sounds and press **Continue** to compare the two sets of photos side by side for the same city and period. The comparison lasts until you return home.
4. Select **Start tour** in the preview or **Continue** on the city screen for fullscreen. If the browser restricts fullscreen, the photograph fills the window. **Details** explains which sounds match the scene and lets you switch to all photos in the chosen period in chronological order. Choosing another city in **Details** searches across its eras.
5. Look around with the side arrows, keyboard arrows or dragging. **Pause** controls the postcard, **Show still** switches a moving scene to its interactive photo, and **Next** advances the tour. When the photo has focus, use `Enter` to advance and `Shift+Enter` to go back. **Details** includes the description, credits, scene list, zoom, framing and depth controls.
6. Select **Finish** on the last scene to pause the postcard and optionally write a reflection. **Gallery** returns to the last scene. On the live demo, check the consent box and select **Send & finish** to share the note. **Skip** returns home without submitting.

### Reflection collection

The GitHub Pages demo submits to the separate **Somewhere Like Home reflections** Sites service. Its Cloudflare D1 table `reflections` assigns an incrementing ID per submission. Numbers can have gaps. The table holds the note, a random retry code per submission and a consent version. It does not store visitor profiles or selections. Visitors may identify themselves in free text, so keep responses private.

The public submission endpoint accepts writes only. Authorized team members can sign in with ChatGPT to read the newest notes first and use **Download CSV** for the full collection. Both views exclude the original system check. [Private reflections dashboard](https://slh-reflections-ritk.gracefulmodel1024.chatgpt.site/dashboard)

Free-text submissions are unverified. The origin check limits browser access but cannot authenticate submitters or prevent all spam.

Other origins and the portable demo cannot send notes. No older browser-local notes are uploaded. If a submission fails, the demo preserves the draft until the visitor retries or skips.

### Accessibility and device support

- Enable **Narrate gallery scenes** in **Audio & captions** before the tour or toggle **Voiceover** in the gallery. **Details → Replay description** repeats the current scene. Speech uses an English browser voice, preferring a local voice if available. The postcard gets quieter during speech. Postcard mute and volume are independent of narration. Text descriptions remain available in **Details**.

- Open **Audio & captions** before previewing a sound or from **Details** in the gallery. Mute, adjust the volume, or turn on captions showing which sounds are active. Captions use the playback clock, including the synchronized car in South Wedge.
- Tab and Shift+Tab move between controls. In the sound library, use the arrow keys to navigate, Enter to preview and Shift+Enter to add or remove. Checkmarks indicate selected sounds. The library scrolls independently on compact screens.
- When the photograph has focus, arrows pan, + and − zoom and Home resets the view. **Details** includes a text description and buttons for vertical movement. The system reduced-motion preference starts motion scenes as stills and removes animated camera easing and parallax.
- The design targets [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Run `npm ci` then `npm run test:ui` with Chrome installed. Set `BROWSER_CHANNEL=msedge` to run with Edge. The checks exercise keyboard focus, dialogs, layout, control size and automated axe rules. Before an exhibit, also test with screen readers, touch devices, the intended TV remote and visitors who use assistive technology.

South Wedge uses the Vidu clip. When Car passing is selected, its loudest moment lands at 8.5 seconds on each loop. The other sounds continue on the postcard timeline.

Try **Soft birdsong + Dog barking + Cicadas** for Rochester porches in the 2010s or **Waves on shore + Footsteps on gravel + Wind in trees** for the Charlotte boardwalk in the 2020s. In Dubai, try **Café terrace + Footsteps on gravel + Wind in trees** in the 2020s for a walk along the marina.

The campus-city tours include Dubai Creek and the souk, Zagreb’s trams and market, Dubrovnik’s Old Town and harbor, and Rochester-area visits to RIT’s Henrietta campus, High Falls, and The Strong National Museum of Play. The international photographs show the cities around the campuses.

The menus use backgrounds reconstructed from the pixel-art Canva designs. The gallery keeps the original photo and video content, and the reflection returns to the opening room. Press Start 2P and Nunito are bundled for offline use. The 20 tiles contain outdoor sounds. Personal choices travel with the visitor and are not historical audio from the scene. See [the photo index](data/GALLERY.md) for locations, dates and source links.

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
│   │       ├── library.js         # City and decade filtering, sound matching
│   │       ├── camera.js          # Testable framing, pan limits and depth offsets
│   │       └── gallery.js         # WebGL rendering, viewer controls and fullscreen
│   └── assets/
│       ├── ui/                    # Full-screen background artwork
│       ├── fonts/                 # Local typefaces and their licenses
│       ├── sounds/                # Processed PCM WAVs used by the app
│       ├── images/
│       │   ├── archival/          # Display photographs
│       │   ├── depth/             # AI-estimated depth maps
│       │   └── reconstructions/   # Hand-guided color studies
│       └── catalog.js             # Generated media metadata and audio analysis
├── pipeline/
│   ├── download_assets.py         # Downloads the reference media and model weights
│   ├── prepare_assets.py          # Full media build, including YAMNet audio
│   └── prepare_gallery.py         # Gallery-only depth inference, color and catalog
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
| `npm test` | Verify audio arrangement and rendering, gallery camera geometry and scene matching |
| `npm run examples` | Generate the three comparison WAVs |
| `npm run build` | Refresh both Pages entry points and rebuild the offline demo |

## Add photographs or sound recordings

Put raw audio files into `data/raw/audio/` and raw photographs into `data/raw/photos/`. Add or update their entries in `data/manifest.json`. Each sound has a filename, display name, description, `bed` or `event` mode, and source credit. Each scene has a filename, city, title, era, description, and credit. The asset pipeline produces the frontend WAVs, photographs, depth maps and `catalog.js` from that manifest. The first 20 sounds in the manifest form the grid. Additional recordings appear under More sounds. A sound can set start in seconds and level as a playback multiplier. A scene needs a four-digit year or year range in date. The optional download field gives the source media URL.

To retrieve the demo's reference media and model weights on another machine, or regenerate the media after editing the manifest:

```powershell
.\.venv\Scripts\python.exe pipeline/download_assets.py
.\.venv\Scripts\python.exe pipeline/prepare_assets.py
npm run examples
npm run build
```

Downloaded originals and model weights live in `data/`. Git excludes the raw source media, model weights, virtual environment and package caches. Keep source/rights information in the manifest and `data/credits/`. The processed assets and portable demo are included so a collaborator can run the frontend immediately.

## Technical architecture

### Audio pipeline

Python runs YAMNet on each recording and extracts its label confidence over time, RMS envelope and spectral energy. `arrangement.js` uses those AI-derived features to choose excerpts and evaluate many seeded schedules. Each schedule has variable durations, timing, overlapping events, fading ambience passages and changing pan. The renderer mixes all samples into a 30-second, stereo buffer. `mixer.js` plays and exports that buffer through the visitor interface. The example generation script uses the exact same planner and renderer as the app.

### Matching photos to sounds

For each photo in `data/manifest.json`, list the sound IDs that best describe the setting in `soundTags` and plausible background sounds in `ambientTags`. Use each ID once per photo. For example, a café entrance might have `cafe` as a direct match and `steps` as a background sound.

In the selected city and period, each direct match earns three points and each background match earns one. When the visitor selects Waves on shore or Running water and photos with those tags exist, the tour stays with those water scenes. When this pool contains street-level matches, photos marked with `"viewpoint": "overhead"` stay in **All scenes**. The preview keeps up to five photos scoring at least half the best score. If no tags match, the full tour is available. Rearranging the same three recordings leaves the picks unchanged.

### Gallery pipeline

Python runs Depth Anything V2 Small against each source photograph and saves the relative inverse-depth map. `gallery.js` uses WebGL to map the photograph to a mesh. Moving the view shifts nearer parts of that mesh a little more than faraway parts. The math in `camera.js` separates the view movement from that depth offset: the available pan depends on what sits outside the current frame at each window size and zoom level.

New scenes use the source photograph in its original tones and a matching depth map, both compressed as WebP. The four original scenes have hand-guided color masks that preserve the source photograph’s light and dark detail. The depth map helps separate foreground subjects from the sky, and the same crop is applied to the colorized photo and the depth mesh to avoid warping scan borders. The two Prishtina studies use the original-resolution archive uploads. The palette is an estimate; the renderer explores the source image and does not invent scenery outside the photograph or reconstruct surfaces behind objects. A true panorama would need archival views covering adjoining angles or a separately labeled interpretation of the missing areas.

To regenerate and test the color studies from the checked-in assets without downloading models or preparing audio:

```powershell
.\.venv\Scripts\python.exe pipeline/prepare_gallery.py
.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_gallery_assets.py
npm run build
```

To regenerate depth for one scene from raw media, with the Python requirements installed:

```powershell
.\.venv\Scripts\python.exe pipeline/download_assets.py --scene rochester-high-falls
.\.venv\Scripts\python.exe pipeline/prepare_gallery.py --from-raw --scene rochester-high-falls
```

Repeat `--scene` in either command to target several scenes. Use `--gallery` on the downloader and omit `--scene` on the builder to process the whole gallery. Scene credits and crop settings are in `data/manifest.json`; the current mask guides are in `pipeline/prepare_gallery.py`. The gallery-only build updates scene metadata without rerunning YAMNet or changing the audio catalog.

The gallery and sound engine are separate from application navigation, so future fullscreen desktop and VR interfaces can build on the existing media and algorithms.

## Credits

The app's Sources & method dialog lists the models and media attributions. The reference audio includes Creative Commons and public domain recordings, including selections from ESC-50 for this noncommercial educational prototype. See `data/manifest.json` and `data/credits/ESC-LICENSE.txt` for the underlying source information.
