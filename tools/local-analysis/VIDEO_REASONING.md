# Sampled-video reasoning boundary

`video_reasoning.py` validates and source-binds hypotheses from a vision-language
model. It does not load model weights or implement a handball classifier by itself.
The first planned local trial uses the official Qwen3-VL-2B-Instruct GGUF Q4_K_M
language weights and Q8_0 projector, with a portable CPU llama.cpp runtime.

## Contract

The model returns one JSON object with `scene`, `phase`, `summary` and `actions`.
Scenes: `court_play`, `close_up`, `audience`, `unknown`. Phases: `set_attack`,
`transition`, `restart_setup`, `unknown`. Actions are optional, capped at two,
and explicitly named `possible_*`. Each action references at least two distinct,
ordered frame indices from the caller's actual sample set and includes a reason.

The caller supplies original source/model SHA256, per-image SHA256, exact supplied
frame indices and nominal video timestamps. The model cannot create timestamps,
replace this provenance, provide a reviewed status or write canonical events.
Audience/close-up/unknown scenes cannot supply tactical actions. Single images
cannot supply action hypotheses. Invalid JSON, duplicate fields, invented frame
IDs, duplicate actions, timestamp reversal, missing digests and oversized responses
are rejected.

Frame IDs must increase in the same order as source video times. Binding also
snapshots the caller's frame metadata: later edits to the caller's sample list
cannot silently change the evidence retained in an existing result.

`bind_response` returns `sesen.video-reasoning.v1`, always `status: unreviewed`,
`accuracy_measured: false`, and `confirmed_events: []`. Self-reported confidence
is not accepted as a calibrated probability. Valid syntax and source references
do not prove the model interpreted the images correctly.

## Evaluation before integration

1. Verify runtime compatibility, complete official weight hashes, offline mode,
   bounded memory/context and no implicit model/media downloads.
2. Check non-play abstention, a wide court frame, a restart sequence and continuous
   attack footage from distinct source intervals. Preserve raw outputs and failures.
3. Obtain independent coach labels for held-out sequences covering passes, shots,
   crosses, screens, transitions, restarts, replays and camera cuts. Unknown and
   invisible-ball states are valid; a pose alone is not proof of a shot.
4. Measure per-class false positives/negatives, duplicate proposals, temporal
   localization and CPU latency. A three-case sanity check is not model accuracy.
5. Only expose useful validated proposals for review in the main app. Keep
   formation/metric gates, account isolation and correction-basis invalidation.

The initial trial files live outside the application under `outputs/vlm-trial-2026-10-29`.
At the time this boundary was added, the portable runtime had passed its version
check, weights were still downloading, and **no Qwen inference result or useful
tactical accuracy had been established**. Production inference, a running remote
service and automatic-statistics updates are not part of this change.

### Trial results checked on 2026-10-30

The local audience trial finished in 158.45 seconds, but invented a possible
screen and an unavailable frame ID; its response was rejected. A three-frame
attack trial exceeded its 15-minute limit without producing a final response.
These are failed model trials, not useful tactical analysis or measured accuracy.
Both additional provenance regressions described above failed before their
fixes.

The authorized free Colab Tesla T4 trial subsequently completed eight real
outputs on the same four selected JPEGs: six with the pinned full2B checkpoint
and two with full4B (`ebb281ec70b05090aa6165b016eac8ec08e71b17`). No complete
match was uploaded, no paid compute or Drive mount used, and no app events written.
The isolated official MCP bridge was closed after the experiment; no global MCP
configuration changed. A local launcher adapter targets the approved saved
notebook instead of the official bridge's blank scratchpad default, preserving
its localhost/authentication/origin controls.

2B's baseline descriptions misinterpret score/clock content. Its restricted
prompt invents a red-shirt shooting suggestion and returns an action string
without evidence; the strict validator rejects that real output. This rejection
is now a regression fixture. 4B returns valid action objects with supplied frame
references, but its proposed pivot cooperation is justified only by generic
positioning and remains unvalidated. Audience abstention works on this single
negative frame; no general accuracy claim follows. Court/audience4B generation
plus preprocessing took9.387s/3.901s after a257.029s model download/load. This is
not whole-video throughput.

Frozen responses, prompt versions, nominal source times, per-image hashes, raw
MCP receipts, an Arabic HTML review, and the decision report are outside the app
under `outputs/colab-bridge-trial-2026-10-30`. Full local-analysis suite:61 tests
passed using the dedicated spatial venv. Keep the generic VLM experimental until
continuous source-verified sequences and independent coach labels establish
useful tactical precision. Valid JSON is not proof of a valid tactic.

Primary sources:

- https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF
- https://github.com/ggml-org/llama.cpp/tree/master/tools/mtmd
- https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct/tree/ebb281ec70b05090aa6165b016eac8ec08e71b17
- https://github.com/googlecolab/colab-mcp/tree/b9ab3899e0f1fa493390b1fd6d54aa2e464ecdf1
