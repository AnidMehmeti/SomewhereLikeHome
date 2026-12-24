"""Create browser-ready recordings, YAMNet profiles, and Depth Anything maps."""
import json
import io
import os
from math import gcd
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('MPLCONFIGDIR', str(ROOT / '.cache' / 'matplotlib'))

import mediapipe as mp
from mediapipe.tasks.python.components.containers.audio_data import AudioData
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

if __package__:
    from .prepare_gallery import load_depth_model, prepare_scene
else:
    from prepare_gallery import load_depth_model, prepare_scene

DATA = ROOT / 'data'
RAW_AUDIO = DATA / 'raw' / 'audio'
RAW_PHOTOS = DATA / 'raw' / 'photos'
MODELS = DATA / 'models'
ASSETS = ROOT / 'frontend' / 'assets'

MANIFEST = json.loads((DATA / 'manifest.json').read_text(encoding='utf-8'))


def classify(classifier, signal, sample_rate):
    audio_clip = AudioData.create_from_array(signal.astype(np.float32), float(sample_rate))
    results = classifier.classify(audio_clip)
    frames = []
    totals = {}
    for result in results:
        candidates = []
        for head in result.classifications:
            for prediction in head.categories[:4]:
                label = prediction.category_name or prediction.display_name
                if not label:
                    continue
                score = round(float(prediction.score), 4)
                candidates.append({'label': label, 'score': score})
                totals[label] = totals.get(label, 0) + score
        frames.append({'time': round((result.timestamp_ms or 0) / 1000, 3), 'labels': candidates})
    labels = [{'label': label, 'score': round(score / max(1, len(frames)), 4)} for label, score in sorted(totals.items(), key=lambda pair: -pair[1])[:4]]
    return labels, frames


def sound_profile(signal, sample_rate):
    size = max(1, sample_rate // 4)
    envelope = [float(np.sqrt(np.mean(block**2))) for block in np.array_split(signal, max(1, round(len(signal) / size)))]
    rms = float(np.sqrt(np.mean(signal**2)))
    windowed = signal[:min(len(signal), 6 * sample_rate)]
    spectrum = np.abs(np.fft.rfft(windowed * np.hanning(len(windowed))))
    frequencies = np.fft.rfftfreq(len(windowed), 1 / sample_rate)
    bands = [float(np.sum(spectrum[(frequencies >= low) & (frequencies < high)]**2)) for low, high in [(0, 250), (250, 1000), (1000, 4000), (4000, 16000)]]
    total = max(1e-12, sum(bands))
    return {'rms': rms, 'peak': float(np.max(np.abs(signal))), 'envelope': [round(value, 5) for value in envelope], 'bands': [round(value / total, 4) for value in bands]}


def decode_recording(path):
    try:
        return sf.read(path, always_2d=True, dtype='float32')
    except sf.LibsndfileError:
        # Some archive Ogg files include an ancillary Skeleton metadata stream.
        # Retain the Vorbis stream's original complete pages for libsndfile.
        raw = path.read_bytes()
        if raw[:4] != b'OggS':
            raise
        pages, serial, pos = [], None, 0
        while pos + 27 <= len(raw) and raw[pos:pos+4] == b'OggS':
            segments = raw[pos + 26]
            body = pos + 27 + segments
            end = body + sum(raw[pos+27:body])
            page_id = raw[pos+14:pos+18]
            if raw[body:body+7] == b'\x01vorbis':
                serial = page_id
            if page_id == serial:
                pages.append(raw[pos:end])
            pos = end
        if not pages:
            raise
        return sf.read(io.BytesIO(b''.join(pages)), always_2d=True, dtype='float32')


def prepare_sounds():
    audio_options = mp.tasks.audio.AudioClassifierOptions(base_options=mp.tasks.BaseOptions(model_asset_path=str(MODELS / 'yamnet.tflite')), max_results=4)
    target_rate = 32000
    entries = []
    with mp.tasks.audio.AudioClassifier.create_from_options(audio_options) as classifier:
        for sound in MANIFEST['sounds']:
            sound_id = sound['id']
            signal, source_rate = decode_recording(RAW_AUDIO / sound['filename'])
            start = int(sound.get('start', 0) * source_rate)
            length = int(sound.get('seconds', 12) * source_rate)
            signal = signal[start:start + length].mean(axis=1)
            divisor = gcd(source_rate, target_rate)
            signal = resample_poly(signal, target_rate // divisor, source_rate // divisor).astype(np.float32)
            signal -= np.mean(signal)
            if sound.get('soften'):
                # Keep the low cooing audible without emphasizing piercing chirps.
                low = sosfilt(butter(2, 2600, fs=target_rate, output='sos'), signal)
                signal = (.36 * signal + .64 * low).astype(np.float32)
            signal *= min(5, .84 / max(1e-6, np.max(np.abs(signal))))
            fade = min(320, len(signal) // 3)
            signal[:fade] *= np.linspace(0, 1, fade)
            signal[-fade:] *= np.linspace(1, 0, fade)
            labels, frames = classify(classifier, signal, target_rate)
            filename = f'{sound_id}.wav'
            sf.write(ASSETS / 'sounds' / filename, signal, target_rate, subtype='PCM_16')
            entry = {key: value for key, value in sound.items() if key not in {'filename', 'download', 'start', 'seconds', 'soften'}}
            entries.append({**entry, 'url': f'assets/sounds/{filename}', 'duration': round(len(signal) / target_rate, 2), 'labels': labels, 'frames': frames, **sound_profile(signal, target_rate)})
            print(f'{sound["name"]}: {labels[:2]}', flush=True)
    return entries


def prepare_scenes():
    model = load_depth_model(MODELS / 'depth.onnx')
    return [prepare_scene(scene, ASSETS, RAW_PHOTOS, model) for scene in MANIFEST['scenes']]


if __name__ == '__main__':
    (ASSETS / 'images' / 'archival').mkdir(parents=True, exist_ok=True)
    (ASSETS / 'images' / 'depth').mkdir(parents=True, exist_ok=True)
    (ASSETS / 'sounds').mkdir(parents=True, exist_ok=True)
    data = {'sounds': prepare_sounds(), 'scenes': prepare_scenes(), 'audioModel': 'YAMNet', 'depthModel': 'Depth Anything V2 Small (quantized ONNX)'}
    (ASSETS / 'catalog.js').write_text('window.HOME_CATALOG = ' + json.dumps(data, indent=2, ensure_ascii=False) + ';\n', encoding='utf-8')
