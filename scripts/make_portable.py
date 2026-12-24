"""Bundle the local web prototype and its processed media into one HTML file."""
from base64 import b64encode
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / 'frontend'


def data_url(path):
    media = FRONTEND / path
    mime = {'.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.wav': 'audio/wav', '.ttf': 'font/ttf', '.mp4': 'video/mp4'}[media.suffix]
    return f'data:{mime};base64,' + b64encode(media.read_bytes()).decode('ascii')


catalog_file = FRONTEND / 'assets' / 'catalog.js'
catalog = json.loads(catalog_file.read_text(encoding='utf-8').removeprefix('window.HOME_CATALOG = ').rstrip().removesuffix(';'))
for sound in catalog['sounds']:
    sound['url'] = data_url(sound['url'])
for scene in catalog['scenes']:
    for key in ('image', 'depth'):
        scene[key] = data_url(scene[key])
    if scene.get('reconstruction'):
        scene['reconstruction']['image'] = data_url(scene['reconstruction']['image'])
    if scene.get('motion'):
        scene['motion']['url'] = data_url(scene['motion']['url'])

html = (FRONTEND / 'index.html').read_text(encoding='utf-8')
for filename in ('css/styles.css', 'css/experience.css'):
    css_path = FRONTEND / filename
    stylesheet = css_path.read_text(encoding='utf-8')
    stylesheet = re.sub(
        r'url\(["\']?([^"\')]+)["\']?\)',
        lambda match: 'url("' + data_url(css_path.parent / match.group(1)) + '")',
        stylesheet,
    )
    html = html.replace(f'<link rel="stylesheet" href="{filename}">', '<style>\n' + stylesheet + '\n</style>')
html = html.replace('<script src="assets/catalog.js"></script>', '<script>window.HOME_CATALOG = ' + json.dumps(catalog, ensure_ascii=False) + ';</script>')
for filename in ('js/audio/arrangement.js', 'js/audio/mixer.js', 'js/gallery/library.js', 'js/gallery/camera.js', 'js/gallery/gallery.js', 'js/app.js'):
    html = html.replace(f'<script src="{filename}"></script>', '<script>\n' + (FRONTEND / filename).read_text(encoding='utf-8') + '\n</script>')

font_licenses = '\n\n'.join(
    '\n'.join(line.rstrip() for line in path.read_text(encoding='utf-8').splitlines())
    for path in sorted((FRONTEND / 'assets/fonts').glob('*-OFL.txt'))
)
html = html.replace('</head>', '<!-- Bundled font licenses\n' + font_licenses + '\n-->\n</head>')

(ROOT / 'demo.html').write_text(html, encoding='utf-8')
print(f'Created demo.html ({len(html.encode("utf-8")):,} bytes)')
