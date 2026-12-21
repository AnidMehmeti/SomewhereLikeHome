"""Bundle the local web prototype and its processed media into one HTML file."""
from base64 import b64encode
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / 'frontend'


def data_url(path):
    media = FRONTEND / path
    mime = {'.jpg': 'image/jpeg', '.png': 'image/png', '.wav': 'audio/wav'}[media.suffix]
    return f'data:{mime};base64,' + b64encode(media.read_bytes()).decode('ascii')


catalog_file = FRONTEND / 'assets' / 'catalog.js'
catalog = json.loads(catalog_file.read_text(encoding='utf-8').removeprefix('window.HOME_CATALOG = ').rstrip().removesuffix(';'))
for sound in catalog['sounds']:
    sound['url'] = data_url(sound['url'])
for scene in catalog['scenes']:
    for key in ('image', 'depth'):
        scene[key] = data_url(scene[key])

html = (FRONTEND / 'index.html').read_text(encoding='utf-8')
html = html.replace('<link rel="stylesheet" href="css/styles.css">', '<style>\n' + (FRONTEND / 'css/styles.css').read_text(encoding='utf-8') + '\n</style>')
html = html.replace('<script src="assets/catalog.js"></script>', '<script>window.HOME_CATALOG = ' + json.dumps(catalog, ensure_ascii=False) + ';</script>')
for filename in ('js/audio/arrangement.js', 'js/audio/mixer.js', 'js/gallery/gallery.js', 'js/app.js'):
    html = html.replace(f'<script src="{filename}"></script>', '<script>\n' + (FRONTEND / filename).read_text(encoding='utf-8') + '\n</script>')

(ROOT / 'demo.html').write_text(html, encoding='utf-8')
print(f'Created demo.html ({len(html.encode("utf-8")):,} bytes)')
