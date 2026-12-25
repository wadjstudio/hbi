# Experimental handball court profile

`handball_court.py` adds an opt-in OpenCV geometric profile for the blue/orange
floor in the supplied broadcast. It is **not a trained handball landmark model**.
It emits normalized image-region and white-line candidates, with no homography,
metric coordinates, verified team identities or confirmed events.

## Use

In the existing source-bound preparation command, append `--court-profile`:

```powershell
python prepare_tactical_sequence.py --tracking tracking.json --video match.mp4 --out new-preparation --court-profile
```

Use the configured local Python environment with NumPy, Pillow and OpenCV.
The command still verifies the original source digest, size, duration, geometry
and nominal sample grid. Each optional `frames[].court_candidate` contains
`state`, `profile`, `court_polygon`, `goal_area_polygon`, `line_segments`,
`metric_calibration: false` and a reason. Missing evidence produces `unavailable`.
The preparation schema remains `sesen.spatial-preparation.v1`; consumers may ignore
the optional field. Default behavior without the flag is unchanged.

An image candidate never becomes a camera seed or metric calibration. Existing
seed validation, camera-flow checks, cuts and unavailable-coordinate behavior
remain authoritative. All preparation and proposals remain unreviewed.

`spatial_cues` reuses current-frame torso classification with overlap masking.
It reports provisional red/white groups, not athlete identities or defensive
roles. `temporal_cues` requires at least two seconds of uninterrupted supporting
observations. Scene, frame-index or timestamp discontinuities break a run.
Pass the actual sampling interval for a grid other than the default 100 ms.
Its image-space grouping output explicitly says `not_a_formation: true`.

## Real-video result, 2026-10-28

The final local run used the existing source-bound 70:10–71:10 derivative,
600 frames at a nominal 10 fps and 960×540, with cached YOLOX-S/ByteTrack boxes.

| Observation | Result |
| --- | ---: |
| Frames with image-region candidates | 552 / 600 |
| Frames with at least three observations of each colour | 23 / 600 |
| Frames with four same-colour observations near the goal region | 0 |
| Eligible frame grouping / sustained grouping candidates | 0 / 0 |
| Metric calibrations / confirmed tactical events | 0 / 0 |
| CPU elapsed time, including rendering | 81.62 s |

552/600 is an emission count, **not detection accuracy**. There is no independently
labelled court or tactical ground truth for this trial. Visual inspection found
the goal region useful in a wide frame, but the large floor hull included parts
outside the playing court and line candidates included advertising/goal structure.
A close-up and spectator shot inspected at sample frames 150 and 585 were rejected.
Those selected observations do not establish general rejection accuracy.

The colour mask is venue-specific; it can fail on other floors, occlusion, lighting
or graphics. Image distance to the goal-region polygon is a heuristic, not metres.
Insufficient evidence remains missing; thresholds were not reduced to force tactics.

## Remaining work before useful automatic tactics

1. A separately licensed handball landmark dataset and trained/validated model,
   with visible/occluded landmark semantics and held-out matches/venues.
2. Frame-dependent metric calibration with independent reprojection evaluation.
3. Reliable observed-player/team coverage, defensive direction and role context.
4. Formation/procedure evaluation against independently labelled sequences;
   ball-dependent passing/shooting additionally requires a validated ball detector.

The reviewed `valentinweyer/handball-computer-vision` repository describes a trained
court stack but did not provide clearly licensed distributable weights in the
reviewed files. Its code/weights were not installed or copied. A dataset's public
licence must not be treated as permission for unrelated pretrained weights.

This change is local tooling only. It does not replace the production tactical
engine or write to Supabase, canonical statistics, tactics, clips or meetings.
