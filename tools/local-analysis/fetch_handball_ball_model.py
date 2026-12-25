"""Download one pinned research checkpoint; do not deserialize or run its contents."""
import argparse
import hashlib
import json
from pathlib import Path
import pickletools
import shutil
import urllib.request
import zipfile

REVISION = '2d04528a4e74e567364eb19cb2d4b4054fc054d7'
SHA256 = '9a278255240a5bdd49a3e669420533de77c5a7ba049a1cd8bec52b492fc81d05'
SIZE = 136716531
URL = ('https://media.githubusercontent.com/media/elymeraj/Handball_Tracking/'
       f'{REVISION}/models/best_ball_fin_53.pt')


def inspect_checkpoint(path):
    path = Path(path)
    if path.stat().st_size != SIZE:
        raise ValueError('Checkpoint size does not match pinned LFS object')
    with path.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    if digest != SHA256:
        raise ValueError('Checkpoint SHA256 does not match pinned LFS object')
    with zipfile.ZipFile(path) as archive:
        entries = [x for x in archive.infolist() if x.filename.endswith('/data.pkl')]
        if len(entries) != 1 or entries[0].file_size > 5_000_000:
            raise ValueError('Unexpected checkpoint pickle layout')
        # Disassemble only: pickletools never constructs checkpoint objects.
        symbols = set()
        for op, arg, _ in pickletools.genops(archive.read(entries[0])):
            if op.name == 'GLOBAL':
                symbols.add(arg.replace(' ', '.'))
            if op.name in ('STACK_GLOBAL', 'EXT1', 'EXT2', 'EXT4'):
                raise ValueError('Unsupported dynamic pickle global')
    return {'revision': REVISION, 'sha256': digest, 'size_bytes': SIZE,
            'globals': sorted(symbols), 'executed': False,
            'license_status': 'Unresolved; local evaluation only, not for redistribution'}


def fetch(path):
    path = Path(path).resolve()
    if path.exists():
        return inspect_checkpoint(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    if shutil.disk_usage(path.parent).free < SIZE + 512 * 1024**2:
        raise ValueError('Insufficient evaluation disk headroom')
    partial = path.with_suffix(path.suffix + '.partial')
    # Exclusive creation prevents overwriting a previous interrupted download.
    with partial.open('xb') as target:
        with urllib.request.urlopen(URL, timeout=45) as source:
            count = 0
            while chunk := source.read(1024 * 1024):
                count += len(chunk)
                if count > SIZE:
                    raise ValueError('Download exceeds pinned checkpoint size')
                target.write(chunk)
    report = inspect_checkpoint(partial)
    partial.rename(path)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(fetch(args.out), indent=2))
