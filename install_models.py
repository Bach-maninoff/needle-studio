"""Optional downloads with pinned checksums. No local recordings are read."""
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile
from io import BytesIO

ROOT = Path(__file__).resolve().parent / '.runtime'


def download(url, digest):
    with urlopen(url, timeout=120) as f:
        data = f.read(65_000_000)
    if sha256(data).hexdigest() != digest:
        raise ValueError('Model integrity check failed')
    return data


if __name__ == '__main__':
    ROOT.mkdir(exist_ok=True)
    pitch = download(
        'https://files.pythonhosted.org/packages/99/0e/3a36d22562daeb0ae3c78ac78da3f8dba96543c5576ed57d4acb8ddbab5b/basic_pitch-0.4.0-py2.py3-none-any.whl',
        '738adb503aae7fdfc7d1e1511aa0ce35052315f260a19531ef4c356708425db0')
    with ZipFile(BytesIO(pitch)) as z:
        (ROOT / 'notes.onnx').write_bytes(z.read('basic_pitch/saved_models/icassp_2022/nmp.onnx'))
        (ROOT / 'BasicPitch-LICENSE').write_bytes(z.read('basic_pitch-0.4.0.dist-info/LICENSE'))
    name = '5c90dfd2-34c22ccb.th'
    weights = download('https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/' + name,
                       '34c22ccb381c6f9fdbf324f04e1e2fe21aaaf293f5ded163a162697ff9a02ddd')
    target = ROOT / 'torch/hub/checkpoints'
    target.mkdir(parents=True, exist_ok=True)
    (target / name).write_bytes(weights)
    print('Basic Pitch and Demucs ready.')
