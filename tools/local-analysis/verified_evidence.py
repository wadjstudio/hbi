"""Validate decoded source-PTS evidence without importing any inference runtime."""
from fractions import Fraction
import hashlib
import json
import math
from pathlib import Path
from PIL import Image


def verify_sequence(path):
    path = Path(path).resolve(strict=True)
    if path.stat().st_size > 5_000_000:
        raise ValueError('Unbounded sequence manifest')
    raw = path.read_bytes()
    data = json.loads(raw)
    if (data.get('schema') != 'sesen.verified-sequence.v1' or
        data.get('time_basis') != 'decoded-source-pts' or data.get('decoded_pts_verified') is not True or
        not 1 <= len(data['frames']) <= 375):
        raise ValueError('Verified source-PTS sequence required')
    base = Fraction(data['time_base'])
    origin = Fraction(data['source']['stream_start_time'])
    if base <= 0:
        raise ValueError('Invalid time base')
    last = -math.inf
    for i, frame in enumerate(data['frames']):
        if type(frame['source_pts']) is not int or frame['frame_index'] != i:
            raise ValueError('Invalid frame index or PTS')
        at = float((frame['source_pts'] * base - origin) * 1000)
        if (type(frame['video_ms']) not in (int, float) or not math.isfinite(frame['video_ms']) or
            abs(frame['video_ms'] - at) > 0.000001 or at <= last or
            not data['start_ms'] <= at < data['end_ms']):
            raise ValueError('Timestamp does not match actual decoded PTS')
        last = at
        image = (path.parent / frame['image']).resolve(strict=True)
        if (not image.is_relative_to(path.parent) or
            hashlib.sha256(image.read_bytes()).hexdigest() != frame['image_sha256']):
            raise ValueError('Frame image changed or escaped sequence directory')
        with Image.open(image) as decoded:
            if decoded.size != (frame['width'], frame['height']):
                raise ValueError('Frame geometry mismatch')
    return data, hashlib.sha256(raw).hexdigest()
