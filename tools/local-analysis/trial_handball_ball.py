"""Bounded CPU evaluation of the pinned handball ball model on verified frames."""
import argparse
import importlib.metadata
import json
from pathlib import Path
import time

import numpy as np
from PIL import Image, ImageDraw
from fetch_handball_ball_model import inspect_checkpoint
from verified_evidence import verify_sequence


def select_frames(frames, limit):
    if type(limit) is not int or not 1 <= limit <= 67:
        raise ValueError('Frame limit must be 1–67')
    if len(frames) <= limit:
        return frames
    if limit == 1:
        return frames[:1]
    return [frames[round(i * (len(frames) - 1) / (limit - 1))] for i in range(limit)]


def letterbox(image, size=800):
    ratio = min(size / image.width, size / image.height)
    width, height = round(image.width * ratio), round(image.height * ratio)
    left, top = (size - width) // 2, (size - height) // 2
    canvas = Image.new('RGB', (size, size), (114, 114, 114))
    canvas.paste(image.resize((width, height), Image.Resampling.BILINEAR), (left, top))
    array = np.asarray(canvas).transpose(2, 0, 1).astype(np.float32) / 255.
    # Actual rounded dimensions are used for inverse coordinates.
    return np.ascontiguousarray(array[None]), (width / image.width, height / image.height, left, top)


def decode_predictions(prediction, geometry, width, height, threshold=.15):
    values = np.asarray(prediction)
    if values.ndim != 3 or values.shape[0] != 1 or values.shape[1] != 5:
        raise ValueError('Expected YOLOv8 single-class output [1,5,N]')
    sx, sy, left, top = geometry
    candidates = []
    for x, y, w, h, score in values[0].T:
        if not np.isfinite([x, y, w, h, score]).all() or not threshold <= score <= 1 or w <= 0 or h <= 0:
            continue
        box = np.clip([(x-w/2-left)/sx/width, (y-h/2-top)/sy/height,
                       (x+w/2-left)/sx/width, (y+h/2-top)/sy/height], 0, 1).tolist()
        if box[2] <= box[0] or box[3] <= box[1]:
            continue
        candidates.append({'box': box, 'confidence': float(score), 'status': 'unreviewed'})
    selected = []
    for candidate in sorted(candidates, key=lambda x: x['confidence'], reverse=True)[:300]:
        a = candidate['box']
        duplicate = False
        for other in selected:
            b = other['box']
            overlap = max(0, min(a[2], b[2])-max(a[0], b[0])) * max(0, min(a[3], b[3])-max(a[1], b[1]))
            union = (a[2]-a[0])*(a[3]-a[1]) + (b[2]-b[0])*(b[3]-b[1]) - overlap
            if union > 0 and overlap / union > .45:
                duplicate = True
                break
        if not duplicate:
            selected.append(candidate)
        if len(selected) == 20:
            break
    return selected


def load_model(path):
    audit = inspect_checkpoint(path)
    import torch
    from ultralytics.nn import modules, tasks
    # Fixed trusted architecture symbols, never imports derived from checkpoint text.
    allowed = [set, torch.nn.SiLU, torch.nn.BatchNorm2d, torch.nn.ModuleList,
               torch.nn.Sequential, torch.nn.Conv2d, torch.nn.MaxPool2d, torch.nn.Upsample,
               modules.Bottleneck, modules.C2f, modules.DFL, modules.SPPF, modules.Concat,
               modules.Conv, modules.Detect, tasks.DetectionModel]
    symbols = {f'{item.__module__}.{item.__name__}' for item in allowed}
    unsafe = set(torch.serialization.get_unsafe_globals_in_checkpoint(path))
    if unsafe - symbols:
        raise ValueError(f'Unexpected checkpoint symbols: {sorted(unsafe - symbols)}')
    torch.set_num_threads(2)
    with torch.serialization.safe_globals(allowed):
        checkpoint = torch.load(path, map_location='cpu', weights_only=True)
    model = checkpoint.get('model')
    if type(model) is not tasks.DetectionModel or model.names != {0: 'ballon'}:
        raise ValueError('Unexpected model type or class mapping')
    return model.float().eval(), audit


def contact_sheet(sequence, rows, output):
    columns = 3
    sheet = Image.new('RGB', (columns*480, ((len(rows)+columns-1)//columns)*304), '#07151b')
    draw = ImageDraw.Draw(sheet)
    for index, row in enumerate(rows):
        x, y = index % columns*480, index//columns*304
        with Image.open(sequence.parent / row['image']) as raw:
            image = raw.convert('RGB')
        image.thumbnail((472, 266))
        sheet.paste(image, (x+4, y+4))
        for candidate in row['ball_proposals']:
            a, b, c, d = candidate['box']
            draw.rectangle((x+4+a*image.width, y+4+b*image.height,
                            x+4+c*image.width, y+4+d*image.height), outline='#ffcb55', width=2)
        draw.text((x+5, y+273), f"#{row['frame_index']}  {row['video_ms']/1000:.2f}s  candidates={len(row['ball_proposals'])}", fill='white')
        draw.text((x+5, y+288), 'UNREVIEWED - no shot/pass/possession inferred', fill='#ffcb55')
    sheet.save(output)


def trial(sequence, model_path, output, limit=12, threshold=.15):
    if not 0 < threshold < 1:
        raise ValueError('Threshold must be between zero and one')
    sequence = Path(sequence).resolve(strict=True)
    output = Path(output).resolve()
    if output.exists() or output.with_suffix('.jpg').exists():
        raise ValueError('Use a new output path')
    data, digest = verify_sequence(sequence)
    chosen = select_frames(data['frames'], limit)
    model, audit = load_model(model_path)
    import torch
    rows = []
    started = time.monotonic()
    with torch.inference_mode():
        for frame in chosen:
            with Image.open(sequence.parent/frame['image']) as raw:
                image = raw.convert('RGB')
            tensor, geometry = letterbox(image)
            tick = time.monotonic()
            prediction = model(torch.from_numpy(tensor))
            prediction = prediction[0] if isinstance(prediction, tuple) else prediction
            candidates = decode_predictions(prediction.cpu().numpy(), geometry, image.width, image.height, threshold)
            rows.append({**frame, 'ball_proposals': candidates, 'inference_seconds': round(time.monotonic()-tick, 3)})
            print(json.dumps({'analyzed': len(rows), 'target': len(chosen), 'frame_index': frame['frame_index'],
                              'candidates': len(candidates), 'elapsed_seconds': round(time.monotonic()-started, 2)}), flush=True)
    _, after = verify_sequence(sequence)
    if after != digest:
        raise ValueError('Sequence changed during inference')
    # Re-hash checkpoint after use as well.
    inspect_checkpoint(model_path)
    result = {'schema': 'sesen.ball-trial.v1', 'status': 'unreviewed',
              'source_sha256': data['source']['sha256'], 'sequence_sha256': digest,
              'time_basis': data['time_basis'], 'model': audit, 'input_size': 800,
              'threshold': threshold, 'nms_iou': .45, 'device': 'cpu', 'threads': 2,
              'class_mapping': {'0': 'ballon'},
              'versions': {name: importlib.metadata.version(name) for name in ('torch', 'ultralytics', 'numpy', 'pillow')},
              'frames': rows, 'accuracy_measured': False, 'confirmed_events': [],
              'elapsed_seconds': round(time.monotonic()-started, 3),
              'limitations': ['Isolated sampled frames; no ball trajectory or identity',
                             'No metric court calibration, possession, shot or tactical inference',
                             'Checkpoint and dataset rights unresolved; local research evaluation only']}
    output.parent.mkdir(parents=True, exist_ok=True)
    contact_sheet(sequence, rows, output.with_suffix('.jpg'))
    output.write_text(json.dumps(result, indent=2), encoding='utf8')
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sequence', type=Path, required=True)
    parser.add_argument('--model', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--limit', type=int, default=12)
    parser.add_argument('--threshold', type=float, default=.15)
    args = parser.parse_args()
    result = trial(args.sequence, args.model, args.out, args.limit, args.threshold)
    print(json.dumps({'complete': True, 'frames': len(result['frames']),
                      'candidates': sum(len(x['ball_proposals']) for x in result['frames']),
                      'elapsed_seconds': result['elapsed_seconds']}))
