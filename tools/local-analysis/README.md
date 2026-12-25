# SESEN local analysis pilot

## Native-resolution ball-model trial

[HANDBALL_BALL_TRIAL.md](HANDBALL_BALL_TRIAL.md) describes the bounded, separately
installed handball-specific detector experiment and paired generic baseline.
Exact source PTS, image hashes and normalized original coordinates are preserved.
Candidate boxes remain unreviewed and cannot create confirmed tactical events.

## Verified temporal evidence

[VERIFIED_SEQUENCE.md](VERIFIED_SEQUENCE.md) documents the decoded-source-PTS
extractor, pinned detector/tracker analysis and standalone coach review. Images,
overlays and exported manual notes bind to the same exact timestamps and hashes.
This path does not upgrade older nominal sample grids or generate confirmed tactics.

## Experimental sampled-video reasoning

The source-bound hypothesis boundary in [VIDEO_REASONING.md](VIDEO_REASONING.md)
accepts descriptions and review-only action suggestions from an optional visual
model. It rejects invented evidence references and cannot create confirmed match
events. This is experimental tooling, not an established automatic handball engine
or a model executed automatically by the browser.

## Initial tactical-rule proposals

Imported tracking now runs shared local rules for possible path crossings. Explicitly reviewed, frame-specific court/team/phase evidence enables provisional 6:0/5:1 shapes. Evidence seeking, scoped coach decisions and separate exports are implemented; canonical match events remain unchanged. The supplied real sample produced zero eligible proposals, with defensive preparation absent. See [TACTICAL_RULES.md](TACTICAL_RULES.md) for preparation contracts, exact-correction calibration, the no-overwrite batch command and remaining recognition gates.

## Review local engine output inside SESEN

The workstation's **Automatic analysis** tab now accepts the compact `sesen.workbench-analysis.v1` report produced by:

```powershell
python tools/local-analysis/scan_scoreboard.py --video 'C:/path/match.mp4' --ocr-model 'C:/path/crnn_en.onnx' --output 'C:/path/new-analysis' --interval 5
python tools/local-analysis/export_workbench.py --report 'C:/path/new-analysis/scoreboard-analysis.json' --video 'C:/path/match.mp4' --output 'C:/path/workbench.json'
python -m unittest discover -s tools/local-analysis -p test_workbench_export.py
```

The engine profile is still limited to the manually calibrated ON Sport 1280×720 source layout. Existing completed reports can be exported without rerunning inference. Export reads the original video to validate its full SHA256, then computes the existing browser head/tail/size fingerprint. No media is copied or uploaded. Browser binding uses that sampled fingerprint plus exact size and duration tolerance of 1000 ms; it is not a browser full-file integrity check. Model digest and limitations remain in the compact result.

Select the matching saved local video/session in SESEN, open **Automatic analysis**, and import `workbench.json`. Source mismatches, invalid/reversed/out-of-range intervals, duplicate proposal IDs and inconsistent score changes are rejected. Open evidence to seek to the start of an interval, or create a review clip. Clip IDs are deterministic within organization/session/video/proposal scope, so retries do not create extra clip identities. These are review clips without fabricated event evidence links.

Reviewed/dismissed status and coach notes are saved in a separate local Dexie database, keyed by account, organization, session and video. This is application scope separation, not encryption from someone who controls the browser profile. Importing an analysis again preserves existing decisions; importing a different analysis or restoring over existing decisions is rejected. Export the review backup before clearing browser data. This backup is separate from the existing workspace backup and does not include video. These proposals never mutate canonical event/shot statistics; confirmed events still use the existing editor. Python is not invoked automatically by selecting a browser video. Person tracks can now be imported separately as described below; ball tracks remain unsupported.

## Person-track review inside the workstation

Convert an existing bounded `sesen.tracking-comparison.v1` report without rerunning inference:

```powershell
python tools/local-analysis/export_tracking_workbench.py --report 'C:/path/new-comparison/comparison.json' --video 'E:/path/match.mp4' --output 'C:/path/tracking-workbench.json'
python -m unittest discover -s tools/local-analysis -p test_tracking_workbench.py
```

FFprobe must be available. The exporter verifies the actual full source hash, size, duration and aspect ratio, and refuses existing output. Import the resulting `sesen.workbench-tracking.v1` JSON in Automatic analysis after selecting the matching saved local video/session. Browser binding checks the existing sampled fingerprint, size, duration and dimensions. The supplied sample is video 35:00–36:00 at 10 fps, 600 nominal frames and 8563 proposed boxes; these are not accuracy measurements or confirmed athletes.

Show boxes, seek to Sample start, step frames and select a scene:track button or box. Pause on an observed frame to change normalized x1/y1/x2/y2, add a note, hide a proposal or restore the model box. Edits affect that frame only; they do not fill missed people, follow identities across cuts or propagate through the video. Missing observations and playback outside the bounded interval show no boxes. Video aspect/letterboxing is retained at different screen sizes. Sampling times are nominal source times, not verified decoded PTS or the game clock. Camera cuts and identities remain heuristic; full occlusion/re-identification evaluation is pending.

Corrections persist locally by user/organization/session/video. IndexedDB v2 adds a tracking table while preserving OCR reviews. Export `sesen.tracking-review.v1` before clearing browser data; restore it using the same tracking import control with its matching source. Different samples and backups that would replace existing corrections are rejected. Backup files contain no video or credentials and are separate from workspace/OCR backups. Corrections are review notes, not independently validated training labels. Selecting a video still does not launch the engine automatically.

## Dense human annotation and evaluation

`build_annotation_sequence.py` prepares up to 150 consecutive frames from the verified unannotated 10fps comparison derivative. It checks the derivative's SHA256, size, geometry and frame count, preserves inherited source/report hashes, records individual JPEG hashes and verifies the dense source-time grid. It refuses existing output directories. The original full match is neither copied nor rehashed here; the recorded source hash comes from the preceding verified comparison.

```powershell
python tools/local-analysis/build_annotation_sequence.py --comparison 'C:/path/new-comparison' --out 'C:/path/new-annotation-review' --model 'C:/path/yolox_s.onnx' --offset-frame 100 --frames 120
python -m http.server 8774 --bind 127.0.0.1 --directory 'C:/path/new-annotation-review'
python tools/local-analysis/test_annotations.py
node tools/local-analysis/verify_annotation_review.mjs
node tools/local-analysis/verify_annotation_review.mjs 'C:/path/new-annotation-review'
```

Use the optional environment's Python and FFmpeg/FFprobe. Omitting `--model` marks ball predictions `not_run`, never empty completed detections. Existing person suggestions are reused; generic-ball inference is run once per extracted image. The prepared sample contains source-video 35:10.0–35:21.9, 120 frames. Processing took 106.13 seconds on this CPU and produced one ball proposal; visual inspection found it over floor advertising rather than the visible ball. This is not an independent accuracy measurement or useful automatic ball tracker.

The Arabic review supports frame stepping/slider, zoom, pointer or numeric boxes, accepting/correcting person suggestions, adding missed people, scene-local human identities, role/kit review, explicit completeness, undo/redo, and source-bound JSON export/import. Review states never propagate automatically. Ball states distinguish visible, not visible, uncertain and unreviewed. Pending image loads hide stale overlays and block edits. Source Kalman boxes may extend slightly outside the image: the UI labels/clips their visible extent for review, preserves the raw proposal in the sequence and rejects suggestions with no visible area. Export before closing; state is memory-only. Import rejects wrong sources/frames/geometry and refuses to overwrite existing edits. There is no account authentication or hosted persistence in this standalone tool.

After exporting a human review:

```powershell
python tools/local-analysis/annotation_dataset.py --sequence 'C:/path/new-annotation-review/sequence.json' --review 'C:/path/sesen-annotation-review.json' --out 'C:/path/new-reviewed-export'
```

This verifies image files and exports `annotations.review.coco.json`, `ball-only.review.coco.json`, reviewed images and `ball-evaluation.json`. COCO boxes use pixel `[x,y,width,height]`; identities remain scene-local attributes, never athlete records. Mixed-class review can be partial and is **not training data**: standard COCO consumers may ignore the custom completeness attributes. The separate ball-only file includes only explicitly visible/nonvisible ball frames and omits uncertain/unreviewed frames. Broadcast/data rights remain `not_reviewed` and `approved_for_training=false`; no training, dataset publication or automatic app import is performed.

Ball diagnostics use a stated IoU threshold (default 0.25), at most one matched ball per reviewed image, and count unmatched extra proposals as false positives. They exclude uncertain/unreviewed/not-run frames. Zero denominators remain null. Empty reviews therefore produce no accuracy numbers. Model-guided human labels are not an independent blind benchmark; no COCO mAP, HOTA/IDF1, trajectory or tactical accuracy is claimed. Browser tests create synthetic edits in temporary directories; those files are excluded from deliveries.

Experimental local tools, separate from the production analysis workflow. No upload, paid service, cloud worker, database migration or automatic match mutation is performed. Selecting a video in the existing web app does **not** yet invoke this engine.

The pilot implements bounded experiments:

- Full-source **periodic scoreboard OCR**, using a manually calibrated ON Sport 1280×720 layout, real decoded presentation timestamps and a pinned generic CRNN model. Repeat reads produce review-only score-change intervals or discontinuities. They are not confirmed goals, shot attempts, exact event times, tactical classifications or player statistics. Missing/unreliable readings remain null. Regressions do not automatically count an earlier score again.
- A **1–30 second person-track preview**, using a pinned generic YOLOX-tiny model and a one-frame IoU baseline. Track IDs are temporary, can switch/fragment, and do not identify players or teams. This is not ByteTrack. Small balls, player identity, camera calibration, reliable replay classification and tactical event recognition are not implemented.
- An optional **1–90 second controlled comparison**, using that original baseline at 5fps beside YOLOX-S at 640px, lower detection threshold/less aggressive NMS and Supervision 0.27.0 ByteTrack at 10fps. It retains low-confidence associations and lost states internally but draws only currently matched tracks. It also runs IoU on exactly the same S detections as a tracker diagnostic; tracklet/box counts are not accuracy. A source-only view and timestamped local feedback UI accompany the comparison. Multiple settings change in the visual before/after, so changes cannot be attributed to ByteTrack alone.

## Spatial proposals and manual review

The next bounded experiment reuses eight cached JPEGs and the pinned YOLOX-S model. A single inference exposes COCO person (0) and sports-ball (32) proposals independently; generic sports-ball detections are **not a trained handball detector or a ball trajectory**. Torso HSV colour groups can be corrected or excluded in the review UI; colours do not identify teams, goalkeepers, referees or athletes automatically.

```powershell
python tools/local-analysis/probe_spatial.py --comparison 'C:/path/new-comparison' --model 'C:/path/yolox_s.onnx' --out 'C:/path/new-spatial-review' --ball-tiles
python -m http.server 8773 --bind 127.0.0.1 --directory 'C:/path/new-spatial-review'
python tools/local-analysis/test_spatial.py
node tools/local-analysis/verify_spatial_review.mjs
node tools/local-analysis/verify_spatial_review.mjs 'C:/path/new-spatial-review'
```

Use the same optional environment's Python. The experiment expects the documented 600-frame comparison and its eight saved source snapshots, refuses an existing output directory and reports inference, postprocessing and wall timings separately. Vectorised NMS preserves greedy ordering/ties; randomized parity tests compare it with the scalar baseline. A small cached-box microbenchmark does not measure end-to-end throughput or detection accuracy.

`--ball-tiles` adds six overlapping crops per frame and merges their generic-ball proposals; omit it for the cheaper full-frame-only probe. It adds inference cost and does not make the model handball-specific. The COCO class index is verified against the [official YOLOX class list](https://github.com/Megvii-BaseDetection/YOLOX/blob/main/yolox/data/datasets/coco_classes.py).

The standalone review permits a manual ball point, person colour correction/exclusion, and up to four ground correspondences per exact frame. Coordinates are normalized and remain stable when resizing. It exports source/model/image hashes, source time, scene and pending calibration; no events or database writes. Feedback stays in memory until exported. The browser verifier uses synthetic edits in temporary files, never user feedback.

After reviewing four known ground landmarks on a 40×20m court ([IHF court dimensions](https://www.ihf.info/media-center/news/handball-101-understand-essentials-olympic-handball-tournament-begins)), validate the exported geometry:

```powershell
python tools/local-analysis/validate_calibration.py --proposals 'C:/path/new-spatial-review/proposals.json' --feedback 'C:/path/sesen-spatial-feedback.json' --out 'C:/path/new-calibration-validation.json'
```

This rejects mismatched source/frame provenance, coincident/collinear/unstable anchors, crossed mappings and out-of-bounds coordinates. Mathematical validity still requires human landmark approval. The homography applies to that exact image only, never automatically across panning/cuts; there are no inferred metres, speeds or tactical judgements. These tools remain separate from production video selection.

## Longer tracking comparison and reviewer feedback

Use an isolated environment for the optional tracker; it adds no Next/Cloudflare dependency:

```powershell
python -m venv ../sesen-tracking-venv
../sesen-tracking-venv/Scripts/python.exe -m pip install -r tools/local-analysis/requirements-tracking.txt
../sesen-tracking-venv/Scripts/python.exe tools/local-analysis/compare_tracking.py --video 'E:/path/match.mp4' --tiny-model 'C:/path/yolox_tiny.onnx' --small-model 'C:/path/yolox_s.onnx' --output 'C:/path/new-comparison' --start 2100 --duration 60
../sesen-tracking-venv/Scripts/python.exe tools/local-analysis/render_comparison.py --video 'E:/path/match.mp4' --report 'C:/path/new-comparison/comparison.json'
../sesen-tracking-venv/Scripts/python.exe tools/local-analysis/test_tracking.py
python -m http.server 8772 --bind 127.0.0.1 --directory 'C:/path/new-comparison'
```

Open `http://127.0.0.1:8772/index.html`. Switch between the synchronized comparison, updated view and source without overlays; use half-speed, pause and add a timestamped note. Export feedback JSON before closing: notes remain in memory, never become confirmed events and are not sent to Supabase. Browser acceptance for the documented real 60-second sample:

```powershell
node tools/local-analysis/verify_tracking_review.mjs 'C:/path/new-comparison'
```

The comparison is capped at 90 seconds and refuses existing output directories. Models are checksum-pinned, the source SHA256 is computed from the file actually decoded, and source size/modification time are checked again. A flushed observation journal and progress JSON retain partial diagnostics; incomplete runs do not emit a complete report. CPU throughput is measured rather than assumed real time. All three videos are bounded derivatives; the original remains untouched. Source times are nominal preview samples, not calibrated game-clock readings.

The original MOT exporter still accepts only its `sesen.tracking-pilot.v1` report up to 30 seconds. The new comparison uses a separate schema; do not pass its report to that exporter or treat buffered/Kalman states as independent ground truth. Spectators/referees, duplicate/missing boxes, camera motion, cuts and identity swaps remain review gates. The comparison video itself contains no ball/team/court overlay; the separate spatial experiment above adds review aids without automatic tactical judgement.

## Local prerequisites

Python, FFmpeg/FFprobe on PATH, `numpy`, `Pillow`, `onnxruntime`. The pilot was run with Python 3.14.7 and ONNX Runtime 1.26.0 on CPU. Use a project virtual environment when installing dependencies; no Python dependencies are added to the web build. Models and user media belong outside the Git/source package. No GPU timing or complete automated tactical analysis is claimed.

Optional dependencies are pinned in `requirements.txt`. For an environment outside the source checkout:

```powershell
python -m venv ../sesen-analysis-venv
../sesen-analysis-venv/Scripts/python.exe -m pip install -r tools/local-analysis/requirements.txt
```

Use that environment's Python instead of plain `python` in the commands below. The existing web app does not need this environment.

Download the following **ONNX data files only** from the official projects; the runtime verifies their hashes before loading. No remote Python code is executed.

| Model        | Official source                                                                                                                       | SHA256                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| YOLOX-tiny   | [YOLOX release 0.1.1rc0](https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_tiny.onnx)                    | `427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7` |
| YOLOX-S      | [YOLOX release 0.1.1rc0](https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx)                       | `c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063` |
| CRNN English | [OpenCV Zoo model](https://github.com/opencv/opencv_zoo/blob/main/models/text_recognition_crnn/text_recognition_CRNN_EN_2021sep.onnx) | `a84b1f6e11a65c2d733cb0cc1f014aae3f99051e3f11447dc282faa678eee544` |

Both upstream model directories publish Apache-2.0 licenses. The CRNN hash is independently recorded in the upstream Git LFS pointer. The YOLOX hashes record fetched official release artifacts; GitHub did not provide an asset digest for S, so its pinned hash is a local download record rather than an independent signature. The application package contains no model weights. Read [NOTICE.md](NOTICE.md) for provenance.

## Run from the repository root

```powershell
python tools/local-analysis/scan_scoreboard.py --video 'E:/path/match.mp4' --ocr-model 'C:/path/crnn_en.onnx' --output 'C:/path/pilot-output' --interval 5
python tools/local-analysis/build_review.py --video 'E:/path/match.mp4' --analysis 'C:/path/pilot-output/scoreboard-analysis.json'
python tools/local-analysis/render_preview.py --video 'E:/path/match.mp4' --model 'C:/path/yolox_tiny.onnx' --output 'C:/path/preview-output' --start 1600 --duration 12
```

The scoreboard profile is specific to the inspected broadcast. Recalibrate `PILOT_ROIS` and confirm left/right team labels before using another source, even at the same resolution. The scripts refuse a different resolution rather than silently stretching coordinates.

`scoreboard-analysis.json` includes the full source SHA256, real video timestamps, raw OCR strings, uncalibrated character scores, parsed values, missing-data counts and stable candidate UUIDs. `progress.json` records progress/completion. `decode.log` is diagnostic and can contain the private source path. Keep generated output private; it is excluded from version control and the delivery ZIP.

Open generated `review.html` locally in Chrome/Edge and select the original video. It verifies a bounded first/last 1 MiB digest, size, duration and dimensions before enabling playback links. This bounded check is distinct from the full-file audit SHA256. No network request is required. Decisions live in memory; export JSON before closing. Decisions do not write events into Supabase, and confirmed events remain empty. Candidate CSV export is available. The page contains no embedded full-match video or dependency/CDN request.

The tracking MP4 contains overlays burned into a short 5 fps derivative with the corresponding original audio. It is a visual prototype, not a high-frame-rate production export. The original recording is never overwritten. A simple visual-change heuristic resets tracks at suspected cuts; reliable broadcast replay handling remains a future requirement.

## Verification

### Export for optional local annotation and evaluation

```powershell
python tools/local-analysis/export_mot.py --report 'C:/path/preview-output/tracking-analysis.json' --source 'E:/path/match.mp4' --output 'C:/path/new-mot-directory' --width 960 --height 540 --name sesen-pilot
python tools/local-analysis/test_mot.py
```

The exporter uses the standard library only and refuses existing output directories. It writes 10-column `tracks.txt` predictions, `seqinfo.ini`, `frame-times.csv`, an audit manifest and `cvat-review.zip`. MOT frame/box coordinates are 1-based; pixel widths/heights are unchanged. IDs are separated across heuristic cuts, remain temporary and do not identify athletes. Explicit dimensions must match the unannotated preview, and the preview grid must match the report (currently 5 fps, 960×540). Use an unannotated derivative from the same exact segment for review, not the full 25 fps video or the burned-overlay MP4. No video is copied or included in the archive.

The source hash identifies the caller-supplied recording; old pilot reports do not contain a verified source binding, so this hash alone does not prove that the report was inferred from those bytes. The manifest states this limitation. Preview times are nominal sample positions; they do not replace the scoreboard scanner's decoded source PTS or game-clock calibration.

The archive follows [CVAT's MOT format](https://docs.cvat.ai/docs/dataset_management/formats/format-mot/). Its required `gt/gt.txt` filename contains **unreviewed suggestions**, not reviewed ground truth; visibility=1 is a format default, not a measured property. CVAT itself has not been installed or its importer exercised here. Correct person/athlete/official classification and tracks before exporting independent ground truth for [TrackEval](https://github.com/JonathonLuiten/TrackEval). Never evaluate a tracker against its own predictions or treat interpolation as measured ball/player motion. No HOTA/IDF1 accuracy score is claimed.

See [DATA_SOURCES.md](../../DATA_SOURCES.md) for reviewed sources, dataset/code licensing distinctions and the handball-specialist evaluation gates. ByteTrack is optional in the new local comparison; neither CVAT nor TrackEval becomes a mandatory service or runtime dependency.

```powershell
python tools/local-analysis/test_analysis.py
# After building a review page, with installed project Playwright/Chrome:
node tools/local-analysis/verify_review.mjs --review 'C:/path/pilot-output/review.html' --video 'E:/path/match.mp4'
```

The Python behavior checks cover duplicate suppression, one-to-one track assignment, cut reset, CTC repeated digits, repeated score observations, missing clock fields, replay-like score regressions and large gaps. Real-video behavior/results are recorded in `VALIDATION.md`; fixture tests alone establish no handball accuracy.

Next gates are a reviewed handball evaluation set, event-time refinement around candidates, player/ball specialist models, stronger tracking, reviewed camera/replay segmentation, resumable jobs and an authenticated production review/import boundary. No model prediction should bypass that boundary into published statistics.
# Optional unreviewed team/court preparation

See [SPATIAL_PREPARATION.md](SPATIAL_PREPARATION.md) for the source-bound producer, kit grouping, seed-based camera estimates, browser import and explicit limits. This local workflow does not automatically launch when a video is selected and does not create confirmed tactical events.
