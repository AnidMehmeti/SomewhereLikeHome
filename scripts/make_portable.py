"""Bundle the local web prototype and its processed media into one HTML file."""
from base64 import b64encode
from hashlib import sha256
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
# Keep both Pages entry points in sync with the same source markup.
def version_asset(match):
    filename = match.group(2)
    digest = sha256((FRONTEND / filename).read_bytes()).hexdigest()[:12]
    return f'{match.group(1)}="{filename}?v={digest}"'


asset_pattern = r'(href|src)="((?:css|assets|js)/[^"?]+)(?:\?v=[^"]+)?"'
html = re.sub(asset_pattern, r'\1="\2"', html)
online = re.sub(asset_pattern, version_asset, html)
root_page = online.replace('<head>', '<head>\n  <base href="frontend/">', 1)
html = html.replace('href="assets/ui/favicon.png"', f'href="{data_url("assets/ui/favicon.png")}"')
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
for filename in ('js/audio/narrator.js', 'js/reflections.js', 'js/audio/arrangement.js', 'js/audio/mixer.js', 'js/gallery/library.js', 'js/gallery/camera.js', 'js/gallery/gallery.js', 'js/app.js'):
    html = html.replace(f'<script src="{filename}"></script>', '<script>\n' + (FRONTEND / filename).read_text(encoding='utf-8') + '\n</script>')

font_licenses = '\n\n'.join(
    '\n'.join(line.rstrip() for line in path.read_text(encoding='utf-8').splitlines())
    for path in sorted((FRONTEND / 'assets/fonts').glob('*-OFL.txt'))
)
html = html.replace('</head>', '<!-- Bundled font licenses\n' + font_licenses + '\n-->\n</head>')

(ROOT / 'demo.html').write_text(html, encoding='utf-8')
(FRONTEND / 'index.html').write_text(online, encoding='utf-8')
(ROOT / 'index.html').write_text(root_page, encoding='utf-8')
print(f'Created demo.html ({len(html.encode("utf-8")):,} bytes)')
