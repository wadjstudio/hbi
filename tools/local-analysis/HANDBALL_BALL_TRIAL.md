# Handball ball checkpoint evaluation

This optional local CPU experiment compares a handball-trained YOLOv8x detector
with the existing pinned YOLOX-S generic sports-ball class. It does not run when a
coach selects a video in the browser. It cannot create confirmed match events.

## Evidence and runtime

Extract from the original source with `verified_sequence.py --native-resolution`.
The default older 640-wide extractor remains compatible. The same source PTS,
image hashes and frame indexes bind both trial outputs. The default trial chooses
12 evenly spaced existing frames, including both endpoints; it never fabricates
intermediate timestamps. The maximum explicit trial size is 67 frames.

The dedicated checkpoint comes from
[elymeraj/Handball_Tracking](https://github.com/elymeraj/Handball_Tracking), pinned
at `2d04528a4e74e567364eb19cb2d4b4054fc054d7`, file
`models/best_ball_fin_53.pt`. The retained LFS object is 136716531 bytes with SHA256
`9a278255240a5bdd49a3e669420533de77c5a7ba049a1cd8bec52b492fc81d05`.
The repository root does not establish checkpoint/dataset redistribution rights;
keep this as a local research trial pending rights review. Do not include the
weights or trial runtime in an application ZIP or deployment.

`fetch_handball_ball_model.py` bounds the download, checks size and hash, and
disassembles pickle metadata without executing it. Inference only permits a fixed
set of trusted Torch/Ultralytics architecture classes using `weights_only=True`.
It does not fall back to unrestricted deserialization or download missing weights.

Use an isolated Python 3.13 environment on a drive with sufficient headroom. The
trial uses CPU Torch 2.7.1, torchvision 0.22.1 and Ultralytics 8.3.49; the existing
Python 3.14 ONNX tracking environment is unchanged. The CPU Torch pairing is from
[PyTorch's official version instructions](https://pytorch.org/get-started/previous-versions/).
Route package caches and TEMP/TMP to the trial drive. Runtime and model binaries
are local experiment dependencies, not mandatory hosted application dependencies.

## Commands

Run from this directory using the respective environment's Python:

```powershell
python fetch_handball_ball_model.py --out 'E:/path/handball_best_ball_fin_53.pt'
python trial_handball_ball.py --sequence 'E:/path/native/sequence.json' --model 'E:/path/handball_best_ball_fin_53.pt' --out 'E:/path/dedicated.json' --limit 12
python trial_generic_ball.py --sequence 'E:/path/native/sequence.json' --model 'E:/path/yolox_s.onnx' --out 'E:/path/generic.json' --limit 12
python -m unittest test_handball_ball_trial test_verified_analysis -v
```

Set `YOLO_CONFIG_DIR`, `MPLCONFIGDIR`, TEMP and TMP to workspace output directories
before starting the optional runtime. Outputs refuse existing paths. An interrupted
download retains its `.partial` for diagnosis; it is never treated as a checkpoint.

Each trial writes `sesen.ball-trial.v1` JSON and a JPEG contact sheet. Bounding boxes
use normalized original-image coordinates. Dedicated inference uses centered RGB
800x800 letterboxing, float32 in [0,1], confidence 0.15 and NMS IoU 0.45, at most
20 proposals per frame. The generic baseline shares the evidence, sample and
thresholds but uses its own trained architecture/input size; this is a system
comparison, not an isolated test of training data alone.

Candidate count is not detection accuracy. Review visible balls, false positives,
misses and occlusions on the source frames before computing precision/recall. No
interpolation, possession, pass, shot, metric speed or tactical labels are inferred.
These experimental outputs are not silently imported into the existing browser
person-track format. A reviewed trajectory and calibrated court remain subsequent
integration work.

## Current match evidence

The November 8 run uses video 35:10–35:18 from the retained Ahly/Zamalek source,
SHA256 `71392536ea1052db63a0a366fc941d4dd32ad00d057d2ba1730362a9d0b88d4b`.
It extracted 67 original-size 1280x720 images at exact decoded PTS. Run receipts and
trial images live outside the application in `outputs/native-ball-trial-2026-11-08`.
Consult that run's receipt for measured execution outcomes; model availability and
passing preprocessing tests do not establish useful ball tracking or tactics.
