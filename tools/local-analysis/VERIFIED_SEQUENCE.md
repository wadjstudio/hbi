# Decoded-timestamp sequence review

`verified_sequence.py` extracts a bounded interval directly from the original
video, rehashes the source, and captures selected images and their presentation
timestamps from the same FFmpeg decoder invocation. `copyts`, frame selection,
`showinfo`, and `fps_mode passthrough` preserve actual PTS. No `fps` filter creates
a nominal grid or duplicate images. Stream start time is retained and subtracted
to obtain video-relative time. The game clock still needs separate calibration.

The input seek bounds processing; `trim` independently enforces the half-open
interval because a demuxer can deliver a frame exactly at its end. Each image has
its own SHA256, source PTS, time base and geometry. Missing/reversed timestamps,
ambiguous timestamp streams, changed media, mismatched image counts, unsupported
rotation or an existing output directory fail without emitting a complete manifest.
Incomplete decode directories remain for diagnosis; they are not complete samples.

`analyze_verified_sequence.py` checks image hashes and PTS, then reuses pinned
YOLOX-S, Supervision0.27.0 ByteTrack, current-patch jersey colour classification,
and the existing geometric blue/orange court profile. It checks all evidence again
after inference. Track IDs are scene-local; lost boxes are not drawn. The tracker
uses the sampling ceiling as its internal FPS assumption; actual source times are
retained, but this does not make variable-step tracking or speeds accurate. Large
gaps or heuristic cuts reset tracking. No metre calibration or ball trajectory is
manufactured. Raw sports-ball proposals are explicitly unreviewed.

The schema `sesen.verified-sequence.v1` is intentionally distinct from older
`nominal-source-samples` tracking bundles. Existing exports are not silently
relabelled as PTS-verified and are not combined with these images by nearest time.

```powershell
python verified_sequence.py --video 'E:/path/match.mp4' --out 'E:/path/sample' --start-ms 2110000 --end-ms 2118000 --sha256 '<known original digest>'
python analyze_verified_sequence.py --sequence 'E:/path/sample/sequence.json' --model 'E:/path/yolox_s.onnx' --out 'E:/path/sample/analysis.json'
python build_verified_review.py --sequence 'E:/path/sample/sequence.json' --analysis 'E:/path/sample/analysis.json' --out 'E:/path/REVIEW.html'
```

Run inside the existing spatial venv with FFmpeg/FFprobe on PATH.
The default output remains 640 pixels wide for existing callers. Use
`--native-resolution` to retain decoded frame dimensions, or `--image-width 800`
for an explicit width. These flags are mutually exclusive. Each manifest records
the requested transform and JPEG encoding. Native mode still re-encodes JPEGs at
quality 2 and does not claim lossless decoded pixels. Extract new images from the
original video for small-ball comparisons; enlarging existing 640-wide samples
cannot recover their discarded detail. Frame selection and PTS are identical for
all three resolution modes.

Limits:15 seconds,
sampling ceiling5–25Hz, at most375 selected images. The review HTML embeds the exact
images and normalized overlays; it needs no server/network. Playback follows actual
source-time differences. Coaches can mark inclusive frame ranges, choose an action
or tracking/ball error, add notes and export `sesen.temporal-review.v1` JSON. Notes
are memory-only until export, unverified manual annotations, and never canonical
events. The export binds source, sequence and analysis hashes plus evidence frames.

## Actual match run — 2026-10-30

- Original match SHA256:71392536ea1052db63a0a366fc941d4dd32ad00d057d2ba1730362a9d0b88d4b.
- Requested video35:10–35:18;67 selected actual-PTS frames, versus the prior three
  sparse frames across nine seconds. Frames between selected images are omitted;
  this is not an all-native-frame action model.
- Analysis64.536s;1438 current tracked person observations;67 image-space court
  candidates;**zero generic sports-ball proposals**. These are diagnostic volumes,
  not tracking accuracy, unique athletes, or validated court detections.
- Automatic tactical proposals remain empty: teams, metric calibration and ball
  trajectory are unverified. Generic2B/4B VLM results from the earlier trial are not
  imported as truth or overlaid on this new sequence.
- Evidence and standalone review: `outputs/dense-sequence-2026-10-30` outside the app.
  A24-image packet was prepared locally for three8-frame temporal GPU windows.
  The human separately approved this new scope; all24 were sent to the existing
  SESEN Colab notebook on a free T4. The original four-image permission was not
  treated as approval for new media. No full match or Drive mount was involved.
- Temporal Qwen4B inference took23.129s/20.557s/20.852s after147.097s load. Three
  responses pass the format contract but contain weak/contradictory action reasons
  (e.g. a possible shot justified as a pass, or a raised arm with no visible ball).
  All automatic tags remain blocked by the local evidence gates. Frozen outputs
  and the combined standalone review are VLM_RESULTS.json and REVIEW_WITH_MODEL.html.

Tests include real FFmpeg VFR media with a nonzero stream origin, preserving an
irregular frame and excluding the exact end boundary; timestamp ambiguity/reversal;
wrong original hash; changed images; shifted overlay times; wrong sequence linkage;
and escaping untrusted text in the embedded HTML data. Full suite70 tests passes.
Browser interaction/appearance needs manual verification: Chrome's URL policy
blocked opening local file URLs, so no browser workaround was attempted.

FFmpeg semantics: https://ffmpeg.org/ffmpeg.html and
https://ffmpeg.org/ffmpeg-filters.html#showinfo . Public pages timed out during this
run; the extraction behavior above was verified using real FFmpeg integration tests.
