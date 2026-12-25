"""Run the existing pinned generic detector on the identical ball-trial sample."""
import argparse
import json
from pathlib import Path
import time
from PIL import Image
from detector import PersonDetector
from trial_handball_ball import contact_sheet, select_frames
from verified_evidence import verify_sequence


def trial(sequence, model, output, limit=12):
    sequence, output = Path(sequence).resolve(strict=True), Path(output).resolve()
    if output.exists() or output.with_suffix('.jpg').exists():
        raise ValueError('Use a new output path')
    data, digest = verify_sequence(sequence)
    chosen = select_frames(data['frames'], limit)
    detector = PersonDetector(model, threshold=.15, nms_threshold=.45)
    rows = []
    started = time.monotonic()
    for frame in chosen:
        with Image.open(sequence.parent/frame['image']) as raw:
            groups, _ = detector.detect_classes(raw.convert('RGB'), {32: .15})
        balls = [{**item, 'status': 'unreviewed', 'box': [item['box'][0]/frame['width'],
                 item['box'][1]/frame['height'], item['box'][2]/frame['width'],
                 item['box'][3]/frame['height']]} for item in groups['sports_ball']]
        rows.append({**frame, 'ball_proposals': balls})
    _, after = verify_sequence(sequence)
    if digest != after:
        raise ValueError('Evidence changed during baseline trial')
    result = {'schema': 'sesen.ball-trial.v1', 'status': 'unreviewed',
              'source_sha256': data['source']['sha256'], 'sequence_sha256': digest,
              'time_basis': data['time_basis'], 'model': {'name': detector.model_name,
              'sha256': detector.model_sha256}, 'threshold': .15, 'nms_iou': .45,
              'frames': rows, 'elapsed_seconds': round(time.monotonic()-started, 3),
              'accuracy_measured': False, 'confirmed_events': [],
              'limitations': ['Generic COCO sports_ball class; no handball-specific validation',
                              'Same frame sample; different model architecture/input size']}
    output.parent.mkdir(parents=True, exist_ok=True)
    contact_sheet(sequence, rows, output.with_suffix('.jpg'))
    output.write_text(json.dumps(result, indent=2), encoding='utf8')
    print(json.dumps({'complete': True, 'frames': len(rows), 'candidates': sum(len(row['ball_proposals']) for row in rows),
                      'elapsed_seconds': result['elapsed_seconds']}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sequence', type=Path, required=True)
    parser.add_argument('--model', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--limit', type=int, default=12)
    args = parser.parse_args()
    trial(args.sequence, args.model, args.out, args.limit)
