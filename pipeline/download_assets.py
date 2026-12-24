"""Download the reference recordings, archive photographs, and pretrained models."""
import argparse
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
ESC_URL = 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/'
USER_AGENT = 'SomewhereLikeHomeStudentDemo/1.0 (educational exhibit; https://github.com/AnidMehmeti/SomewhereLikeHome)'

SOURCES = {
    'raw/photos/rochester-kodak.jpg': 'https://cdn.loc.gov/service/pnp/det/4a20000/4a23000/4a23000/4a23082v.jpg',
    'raw/photos/rochester-river.jpg': 'https://cdn.loc.gov/service/pnp/det/4a10000/4a12000/4a12100/4a12122v.jpg',
    'raw/photos/prishtina-bazaar-full.jpg': 'https://upload.wikimedia.org/wikipedia/commons/4/43/Prishtina_1924.jpg',
    'raw/photos/prishtina-street-full.jpg': 'https://upload.wikimedia.org/wikipedia/commons/d/db/Pristina_1933_Karl_Konig.jpg',
    'raw/audio/rain.ogg': 'https://upload.wikimedia.org/wikipedia/commons/3/3d/Rain.ogg',
    'raw/audio/steps.ogg': 'https://upload.wikimedia.org/wikipedia/commons/1/10/Forest_track.ogg',
    'raw/audio/waves-esc.wav': ESC_URL + 'audio/1-28135-A-11.wav',
    'raw/audio/wind-esc.wav': ESC_URL + 'audio/1-137296-A-16.wav',
    'raw/audio/bells-esc.wav': ESC_URL + 'audio/1-13571-A-46.wav',
    'raw/audio/dog-ui.wav': 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/1-100032-A-0.wav',
    'raw/audio/thunder-ui.wav': 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/1-101296-A-19.wav',
    'raw/audio/train-ui.wav': 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/1-119125-A-45.wav',
    'raw/audio/tram-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/3372.mp3?v=d',
    'raw/audio/cicadas-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/3002.mp3?v=d',
    'raw/audio/kids-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/2746.mp3?v=d',
    'raw/audio/market-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/0130.mp3?v=d',
    'credits/ESC-LICENSE.txt': ESC_URL + 'LICENSE',
    'models/depth.onnx': 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx',
    'models/yamnet.tflite': 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite',
}


manifest = json.loads((DATA / 'manifest.json').read_text(encoding='utf8'))
for kind, folder in [('scenes', 'photos'), ('sounds', 'audio')]:
    for entry in manifest[kind]:
        if 'download' in entry:
            SOURCES['raw/' + folder + '/' + entry['filename']] = entry['download']


def download(item):
    name, url = item
    target = DATA / name
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and target.stat().st_size > 1000:
        return f'{name}: already present', True
    try:
        options = dict(stream=True, timeout=(15, 60), headers={'User-Agent': USER_AGENT})
        if 'upload.wikimedia.org/' in url or 'thumb.wikimedia.org/' in url:
            time.sleep(2)
        response = requests.get(url, **options)
        if response.status_code == 429:
            delay = response.headers.get('Retry-After', '')
            response.close()
            time.sleep(int(delay) if delay.isdigit() else 30)
            response = requests.get(url, **options)
        with response:
            response.raise_for_status()
            temporary = target.with_suffix(target.suffix + '.part')
            with temporary.open('wb') as output:
                for chunk in response.iter_content(262144):
                    output.write(chunk)
            temporary.replace(target)
        return f'{name}: {target.stat().st_size:,} bytes', True
    except requests.RequestException as error:
        return f'{name}: {error}', False


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument('--gallery', action='store_true', help='Download only archive photos and the depth model')
    scenes = {scene['id']: 'raw/photos/' + scene['filename'] for scene in manifest['scenes']}
    selection.add_argument('--scene', action='append', metavar='ID', help='Download a gallery scene and the depth model (repeatable)')
    args = parser.parse_args()
    if args.scene:
        names = ['models/depth.onnx']
        for scene in dict.fromkeys(args.scene):
            if scene not in scenes:
                parser.error(f'Unknown scene: {scene}')
            name = scenes[scene]
            if name not in SOURCES:
                parser.error(f'Supply {name} manually; {scene} has no download URL.')
            names.append(name)
    elif args.gallery:
        names = [name for name in SOURCES if name.startswith('raw/photos/') or name == 'models/depth.onnx']
    else:
        names = SOURCES
    sources = [(name, SOURCES[name]) for name in names]
    with ThreadPoolExecutor(max_workers=2) as workers:
        complete = True
        for message, success in workers.map(download, sources):
            print(message, flush=True)
            complete = complete and success
    if not complete:
        raise SystemExit('Some assets could not be downloaded. Retry or provide them in the indicated folder.')
