"""Download the reference recordings, archive photographs, and pretrained models."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
ESC_URL = 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/'

SOURCES = {
    'raw/photos/rochester-kodak.jpg': 'https://cdn.loc.gov/service/pnp/det/4a20000/4a23000/4a23000/4a23082v.jpg',
    'raw/photos/rochester-river.jpg': 'https://cdn.loc.gov/service/pnp/det/4a10000/4a12000/4a12100/4a12122v.jpg',
    'raw/photos/prishtina-bazaar-full.jpg': 'https://upload.wikimedia.org/wikipedia/commons/4/43/Prishtina_1924.jpg',
    'raw/photos/prishtina-street-full.jpg': 'https://upload.wikimedia.org/wikipedia/commons/d/db/Pristina_1933_Karl_Konig.jpg',
    'raw/audio/rain.ogg': 'https://upload.wikimedia.org/wikipedia/commons/3/3d/Rain.ogg',
    'raw/audio/steps.ogg': 'https://upload.wikimedia.org/wikipedia/commons/1/10/Forest_track.ogg',
    'raw/audio/birds-esc.wav': ESC_URL + 'audio/1-100038-A-14.wav',
    'raw/audio/waves-esc.wav': ESC_URL + 'audio/1-28135-A-11.wav',
    'raw/audio/wind-esc.wav': ESC_URL + 'audio/1-137296-A-16.wav',
    'raw/audio/bells-esc.wav': ESC_URL + 'audio/1-13571-A-46.wav',
    'raw/audio/fire-esc.wav': ESC_URL + 'audio/1-17150-A-12.wav',
    'raw/audio/clock-esc.wav': ESC_URL + 'audio/1-21934-A-38.wav',
    'raw/audio/rooster-ui.wav': 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/1-27724-A-1.wav',
    'raw/audio/door-ui.wav': 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/1-51805-A-33.wav',
    'raw/audio/dog-ui.wav': 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/1-100032-A-0.wav',
    'raw/audio/thunder-ui.wav': 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/1-101296-A-19.wav',
    'raw/audio/train-ui.wav': 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/1-119125-A-45.wav',
    'raw/audio/washing-ui.wav': 'https://raw.githubusercontent.com/karolpiczak/ESC-50/master/audio/1-27165-A-35.wav',
    'raw/audio/kettle-ui.ogg': 'https://upload.wikimedia.org/wikipedia/commons/8/8f/WWS_Whistlingkettle.ogg',
    'raw/audio/tram-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/3372.mp3?v=d',
    'raw/audio/mower-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/0765.mp3?v=d',
    'raw/audio/cicadas-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/3002.mp3?v=d',
    'raw/audio/kids-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/2746.mp3?v=d',
    'raw/audio/market-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/0130.mp3?v=d',
    'raw/audio/frying-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/0143.mp3?v=d',
    'raw/audio/radio-ui.mp3': 'https://bigsoundbank.com/UPLOAD/mp3/0312.mp3?v=d',
    'credits/ESC-LICENSE.txt': ESC_URL + 'LICENSE',
    'models/depth.onnx': 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx',
    'models/yamnet.tflite': 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite',
}


def download(item):
    name, url = item
    target = DATA / name
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and target.stat().st_size > 1000:
        return f'{name}: already present', True
    try:
        with requests.get(url, stream=True, timeout=(15, 60), headers={'User-Agent': 'SomewhereLikeHomeStudentDemo/1.0 (educational sound and photo exhibit)'}) as response:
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
    parser.add_argument('--gallery', action='store_true', help='Download only archive photos and the depth model')
    args = parser.parse_args()
    sources = (
        [(name, url) for name, url in SOURCES.items() if name.startswith('raw/photos/') or name == 'models/depth.onnx']
        if args.gallery else list(SOURCES.items())
    )
    with ThreadPoolExecutor(max_workers=2) as workers:
        results = list(workers.map(download, sources))
    for message, _ in results:
        print(message, flush=True)
    if not all(success for _, success in results):
        raise SystemExit('Some assets could not be downloaded. Retry or provide them in the indicated folder.')
