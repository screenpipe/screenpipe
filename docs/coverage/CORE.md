# Core Engine Coverage Map

This is a behavioral coverage dashboard for Screenpipe's core Rust crates.
It is not line or branch coverage. A mapped suite contributes coverage to
each declared platform and layer based on non-ignored Rust test blocks,
confidence, and criticality.

- Manifest: `docs/coverage/core-engine-map.json`
- Tracked crates: screenpipe-engine, screenpipe-db, screenpipe-sqlite-coordinator, screenpipe-audio, screenpipe-screen, screenpipe-a11y, screenpipe-fs
- Mapped suites: 37
- Mapped Rust files: 423
- Active test blocks: 4151
- Ignored/manual test blocks: 210
- Declared test blocks: 4361
- Weighted coverage points: 3417.9

Confidence weights: strong=1.0, partial=0.7, conditional=0.4, smoke=0.3.
Criticality weights: high=1.0, medium=0.7, low=0.4.
Ignored tests are counted but do not contribute weighted points until they
are explicitly enabled in a runtime lane.

## Platform Summary

| Platform | Suites | Active tests | Ignored tests | Weighted points | Layers | Flows | Critical score |
| --- | --- | --- | --- | --- | --- | --- | --- |
| windows | 33 | 3983 | 187 | 3342.7 | 21 | 11 | 100% |
| macos | 32 | 4025 | 171 | 3336.1 | 22 | 11 | 100% |
| linux | 29 | 3554 | 162 | 2955.1 | 20 | 11 | 100% |

## Crate Summary

| Crate | Suites | Integration files | Source unit files | Active tests | Ignored tests | Weighted points | Flows |
| --- | --- | --- | --- | --- | --- | --- | --- |
| screenpipe-engine | 12 | 23 | 135 | 1924 | 57 | 1480.8 | 10 |
| screenpipe-db | 5 | 70 | 30 | 660 | 36 | 629.2 | 9 |
| screenpipe-sqlite-coordinator | 1 | 0 | 3 | 27 | 0 | 27.0 | 2 |
| screenpipe-audio | 8 | 29 | 55 | 731 | 56 | 639.3 | 5 |
| screenpipe-screen | 6 | 9 | 31 | 390 | 18 | 336.4 | 4 |
| screenpipe-a11y | 4 | 2 | 35 | 416 | 43 | 302.1 | 3 |
| screenpipe-fs | 1 | 0 | 1 | 3 | 0 | 3.0 | 3 |

## Line Coverage

No `cargo llvm-cov` summary was supplied. Behavioral flow coverage above answers
which product risks are represented by tests; line/branch coverage should be
measured separately with `cargo llvm-cov` when the Rust toolchain is available.

Suggested command from the repo root:

```bash
cargo llvm-cov --workspace --summary-only --output-format json > docs/coverage/core-llvm-cov-summary.json
```

Then regenerate with:

```bash
cd apps/screenpipe-app-tauri
bun run coverage:core -- --llvm-cov-summary ../../docs/coverage/core-llvm-cov-summary.json
```

## Layer Matrix

| Layer | windows | macos | linux |
| --- | --- | --- | --- |
| accessibility | 4 suites / 394 active / 35 ignored / 357.5 pts | 4 suites / 449 active / 19 ignored / 357.3 pts | 4 suites / 348 active / 7 ignored / 319.4 pts |
| audio | 10 suites / 877 active / 60 ignored / 785.3 pts | 9 suites / 871 active / 60 ignored / 781.1 pts | 8 suites / 792 active / 59 ignored / 725.8 pts |
| audio-device | 2 suites / 251 active / 10 ignored / 227.3 pts | 2 suites / 251 active / 10 ignored / 227.3 pts | 1 suites / 172 active / 9 ignored / 172.0 pts |
| configuration | 2 suites / 155 active / 3 ignored / 140.7 pts | 2 suites / 155 active / 3 ignored / 140.7 pts | 2 suites / 155 active / 3 ignored / 140.7 pts |
| database | 7 suites / 616 active / 32 ignored / 585.2 pts | 7 suites / 616 active / 32 ignored / 585.2 pts | 7 suites / 616 active / 32 ignored / 585.2 pts |
| db-search | 2 suites / 126 active / 9 ignored / 126.0 pts | 2 suites / 126 active / 9 ignored / 126.0 pts | 2 suites / 126 active / 9 ignored / 126.0 pts |
| engine-lifecycle | 6 suites / 267 active / 1 ignored / 240.5 pts | 6 suites / 267 active / 1 ignored / 240.5 pts | 6 suites / 263 active / 9 ignored / 239.6 pts |
| local-api | 3 suites / 521 active / 13 ignored / 370.4 pts | 3 suites / 521 active / 13 ignored / 370.4 pts | 3 suites / 521 active / 13 ignored / 370.4 pts |
| meeting | 6 suites / 1818 active / 34 ignored / 1485.6 pts | 6 suites / 1818 active / 34 ignored / 1485.6 pts | 4 suites / 1461 active / 30 ignored / 1152.3 pts |
| ocr | 4 suites / 141 active / 7 ignored / 130.8 pts | 4 suites / 134 active / 7 ignored / 128.6 pts | 3 suites / 125 active / 6 ignored / 119.6 pts |
| os-integration | 1 suites / 6 active / 0 ignored / 1.7 pts | 1 suites / 6 active / 0 ignored / 1.7 pts | - |
| performance | 13 suites / 1816 active / 96 ignored / 1612.8 pts | 14 suites / 1945 active / 109 ignored / 1664.4 pts | 13 suites / 1816 active / 96 ignored / 1612.8 pts |
| pipes | 1 suites / 568 active / 4 ignored / 397.6 pts | 1 suites / 568 active / 4 ignored / 397.6 pts | 1 suites / 568 active / 4 ignored / 397.6 pts |
| privacy | 5 suites / 1109 active / 47 ignored / 906.2 pts | 5 suites / 1164 active / 31 ignored / 906.0 pts | 5 suites / 1063 active / 19 ignored / 868.1 pts |
| real-app | - | 1 suites / 129 active / 13 ignored / 51.6 pts | - |
| speaker | 2 suites / 432 active / 18 ignored / 432.0 pts | 2 suites / 432 active / 18 ignored / 432.0 pts | 2 suites / 432 active / 18 ignored / 432.0 pts |
| storage | 4 suites / 712 active / 47 ignored / 596.5 pts | 4 suites / 712 active / 47 ignored / 596.5 pts | 4 suites / 712 active / 47 ignored / 596.5 pts |
| sync | 1 suites / 568 active / 4 ignored / 397.6 pts | 1 suites / 568 active / 4 ignored / 397.6 pts | 1 suites / 568 active / 4 ignored / 397.6 pts |
| timeline | 4 suites / 1365 active / 59 ignored / 1132.2 pts | 4 suites / 1365 active / 59 ignored / 1132.2 pts | 4 suites / 1365 active / 59 ignored / 1132.2 pts |
| transcription | 7 suites / 941 active / 54 ignored / 734.7 pts | 6 suites / 935 active / 54 ignored / 730.5 pts | 6 suites / 935 active / 54 ignored / 730.5 pts |
| ui-events | 4 suites / 855 active / 35 ignored / 648.1 pts | 3 suites / 781 active / 6 ignored / 596.3 pts | 3 suites / 781 active / 6 ignored / 596.3 pts |
| vision-capture | 6 suites / 699 active / 43 ignored / 551.0 pts | 6 suites / 692 active / 43 ignored / 548.8 pts | 5 suites / 683 active / 42 ignored / 539.8 pts |

## Critical Flow Matrix

| Flow | Required layers | windows | macos | linux |
| --- | --- | --- | --- | --- |
| Settings to engine recording config | configuration | covered (strong; engine-config-lifecycle, db-accessibility-ui-events) | covered (strong; engine-config-lifecycle, db-accessibility-ui-events) | covered (strong; engine-config-lifecycle, db-accessibility-ui-events) |
| Engine health, sleep, and lifecycle | engine-lifecycle | covered (strong; engine-config-lifecycle, engine-db-recovery-cli) | covered (strong; engine-config-lifecycle, engine-db-recovery-cli) | covered (strong; engine-config-lifecycle, engine-db-recovery-cli) |
| Capture, OCR, and frame persistence | vision-capture, ocr | covered (partial; screen-capture-ocr-contract, screen-windows-ocr) | covered (strong; screen-capture-ocr-contract, screen-macos-ocr) | covered (partial; screen-capture-ocr-contract) |
| Timeline frame and stream delivery | timeline | covered (strong; db-timeline-frames, engine-api-routes) | covered (strong; db-timeline-frames, engine-api-routes) | covered (strong; db-timeline-frames, engine-api-routes) |
| Local API search and indexing | local-api, db-search | covered (strong; engine-local-api-search-integration) | covered (strong; engine-local-api-search-integration) | covered (strong; engine-local-api-search-integration) |
| Audio record, transcribe, and reconcile | audio, transcription | covered (strong; audio-meetings-speakers-dedup, audio-transcription-pipeline) | covered (strong; audio-meetings-speakers-dedup, audio-transcription-pipeline) | covered (strong; audio-meetings-speakers-dedup, audio-transcription-pipeline) |
| Audio device and stream health | audio-device | covered (strong; audio-device-stream-health, audio-platform-output-capture) | covered (strong; audio-device-stream-health, audio-platform-output-capture) | covered (strong; audio-device-stream-health) |
| Meeting detection and live transcript merge | meeting | covered (strong; engine-meeting-privacy-sync, engine-api-routes) | covered (strong; engine-meeting-privacy-sync, engine-api-routes) | covered (strong; engine-meeting-privacy-sync, engine-api-routes) |
| Privacy filters, DRM guards, and redaction | privacy | covered (strong; engine-meeting-privacy-sync, screen-capture-windowing) | covered (strong; engine-meeting-privacy-sync, screen-capture-windowing) | covered (strong; engine-meeting-privacy-sync, screen-capture-windowing) |
| Accessibility tree and UI event capture | accessibility, ui-events | covered (strong; a11y-core-tree-cross-platform, a11y-windows-tree) | covered (strong; a11y-core-tree-cross-platform, db-accessibility-ui-events) | covered (strong; a11y-core-tree-cross-platform, db-accessibility-ui-events) |
| Performance, backpressure, and liveness | performance | covered (strong; db-timeline-frames, screen-capture-windowing) | covered (strong; db-timeline-frames, screen-capture-windowing) | covered (strong; db-timeline-frames, screen-capture-windowing) |

## Critical Gaps

- windows: no critical gaps in the current manifest.
- macos: no critical gaps in the current manifest.
- linux: no critical gaps in the current manifest.

## Execution Integrity

- Every discovered integration test file in tracked crates is mapped to a suite.
- Every discovered source unit test file in tracked crates is mapped to a suite.
- Both integration and source unit test files are enforced by `--check`.
- Suites with only ignored/manual tests: screen-custom-ocr. They do not contribute weighted points until explicitly run.
- Static counts do not prove a test executed on a given CI runner. Platform `cfg` gates, ignored tests, missing devices, and skipped runtime paths still need job results or llvm-cov data.

## Suite Inventory

| Suite | Crate | Platforms | Layers | Flows | Criticality | Confidence | Kind | Files | Active | Ignored | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a11y-core-tree-cross-platform | screenpipe-a11y | windows, macos, linux | accessibility, ui-events, privacy, performance | accessibility-ui-events, privacy-and-redaction, performance-liveness | high | strong | unit | 14 | 185 | 0 | Cross-platform accessibility config, tree normalization, cache, privacy title matching, events, budget, and activity feed units. |
| a11y-linux-tree | screenpipe-a11y | linux | accessibility, privacy | accessibility-ui-events, privacy-and-redaction | medium | partial | unit | 4 | 28 | 1 | Linux-specific accessibility/incognito normalization tests. |
| a11y-macos-tree | screenpipe-a11y | macos | accessibility, privacy, real-app, performance | accessibility-ui-events, privacy-and-redaction, performance-liveness | high | conditional | mixed | 11 | 129 | 13 | macOS AX unit coverage, a scored 100-case click-attribution policy eval, and real TextEdit/Finder/Obsidian probes. Click attribution and Obsidian live tests are ignored by default when they require a logged-in desktop, app install, or AX permission. |
| a11y-windows-tree | screenpipe-a11y | windows | accessibility, privacy, ui-events | accessibility-ui-events, privacy-and-redaction | high | partial | unit | 8 | 74 | 29 | Windows UIA/accessibility parsing and privacy matching; some UIA tests are ignored where they require a live desktop. |
| audio-device-stream-health | screenpipe-audio | windows, macos, linux | audio-device, audio, performance | audio-device-health, audio-record-transcribe, performance-liveness | high | strong | mixed | 15 | 172 | 9 | Device monitor, device manager, stream buffering, source lag, audio metrics, Bluetooth gap/hallucination regressions, and cross-platform process-tap watchdog counters (process_tap.rs split into src/core/process_tap/ modules). |
| audio-meetings-speakers-dedup | screenpipe-audio | windows, macos, linux | audio, meeting, speaker, transcription | audio-record-transcribe, meeting-live-notes, performance-liveness | high | strong | mixed | 28 | 289 | 14 | Meeting streaming config/controller logic, speaker embedding state, cross-device dedupe simulations, and overlap cleanup coverage. |
| audio-min-speech-ratio-gate | screenpipe-audio | windows, macos, linux | audio, transcription | audio-record-transcribe | high | partial | integration | 1 | 1 | 0 | Synthetic VAD input verifies that a minimum speech ratio of one rejects even a fully spoken chunk and emits no segments. Does not exercise physical devices or live model inference. |
| audio-models-filtering | screenpipe-audio | windows, macos, linux | audio, transcription, privacy | audio-record-transcribe, privacy-and-redaction | medium | partial | mixed | 6 | 20 | 10 | Model-download/TLS guards, ONNX startup smoke, and music-versus-speech filtering. |
| audio-pipeline-benchmarks | screenpipe-audio | windows, macos, linux | audio, transcription, performance | audio-record-transcribe, meeting-live-notes, performance-liveness | medium | partial | benchmark | 9 | 31 | 13 | Benchmark-backed regression probes for VAD, smart mode, meeting audio, quality, cross-device, and end-to-end pipeline timing. Native-window continuity, valid 16 kHz fallback frames and partial-tail regression tests; optional real-model speech-fixture timing is ignored by default. |
| audio-platform-output-capture | screenpipe-audio | windows, macos | audio-device, audio, meeting | audio-device-health, audio-record-transcribe, meeting-live-notes | high | partial | unit | 7 | 79 | 1 | OS-specific output/system-audio capture: CoreAudio process tap and SCK output watchdog plus VPIO health policy on macOS, per-process meeting audio taps on both platforms, and the Windows follow-the-audio output watchdog. Platform impl files are cfg-gated to their target OS. |
| audio-transcription-pipeline | screenpipe-audio | windows, macos, linux | audio, transcription, performance | audio-record-transcribe, meeting-live-notes, performance-liveness | high | partial | mixed | 17 | 133 | 9 | Batch deferral, cleanup, language detection, result normalization, and real recording/transcription tests. Hardware/model-heavy tests are ignored by default. Also covers ffmpeg encode child reaping on error paths. |
| audio-windows-parakeet-provider | screenpipe-audio | windows | audio, transcription | audio-record-transcribe | high | partial | unit | 1 | 6 | 0 | Registers existing CPU override, eligible adapter selection, DXGI ordinal, error fallback and adapter determinism tests. Windows-only; manifest registration does not verify execution on physical GPU hardware. |
| db-accessibility-ui-events | screenpipe-db | windows, macos, linux | database, configuration, accessibility, ui-events, performance | settings-to-engine-config, accessibility-ui-events, performance-liveness | medium | partial | integration | 7 | 28 | 2 | Elements bulk insert, on-screen filtering, UI event batching, DB tier config, and ignored heavy-read real-DB probes. |
| db-audio-meetings-speakers | screenpipe-db | windows, macos, linux | database, audio, meeting, speaker | audio-record-transcribe, audio-device-health, meeting-live-notes | high | strong | integration | 20 | 143 | 4 | Audio transcript dedupe, live meeting mirroring, end-generation and open-meeting invariants, liveness, and speaker reassignment coverage. |
| db-runtime-reliability | screenpipe-db | windows, macos, linux | database, performance | performance-liveness | high | partial | mixed | 18 | 55 | 7 | SQLite hard-fault classification, failpoint VFS injection, fresh-identity recovery verification with integrity/FK/write canaries, query cancellation, close-severs-connections regressions, multi-pool WAL parity, runtime version pinning, and WAL chaos plus memory-pressure probes, plus read-only quarantine self-heal verification for transient IOERR faults. |
| db-search-indexing | screenpipe-db | windows, macos, linux | db-search, ocr, accessibility, performance | local-api-search, capture-ocr-pipeline, accessibility-ui-events, performance-liveness | high | strong | mixed | 14 | 107 | 4 | FTS, tokenizer, OCR snapshot search, query planning, ordering, accessibility search, and contention coverage. |
| db-timeline-frames | screenpipe-db | windows, macos, linux | database, timeline, storage, performance | timeline-streaming, performance-liveness | high | strong | mixed | 41 | 327 | 19 | Frame/audio joins, timeline query shape, suggestions frames, write queue, DB primitives (src/db.rs split into src/db/ modules), feedback record upserts, media eviction anti-join regressions, SAF output registry, semantic storage, and timeline performance. |
| engine-api-routes | screenpipe-engine | windows, macos, linux | local-api, timeline, meeting, transcription | local-api-search, timeline-streaming, meeting-live-notes, audio-record-transcribe | high | partial | mixed | 50 | 461 | 8 | Route/unit coverage for search, health, streaming, meetings, time/timezone, and transcription. Legacy endpoint/websocket tests require local data and remain ignored. |
| engine-capture-timeline | screenpipe-engine | windows, macos, linux | vision-capture, timeline, storage, performance | capture-ocr-pipeline, timeline-streaming, performance-liveness | high | partial | mixed | 25 | 315 | 28 | Covers capture trigger logic, frame/audio linking, hot cache, timeline refresh regressions, fragmented MP4 extraction, and HD-mode control. Several real-data tests are intentionally ignored by default. |
| engine-config-lifecycle | screenpipe-engine | windows, macos, linux | configuration, engine-lifecycle, performance | settings-to-engine-config, engine-health-lifecycle, performance-liveness | high | strong | mixed | 13 | 127 | 1 | Fast logic coverage for the config bridge, health-endpoint identity, tray health debounce, sleep/power policies, and queue backpressure. |
| engine-db-recovery-cli | screenpipe-engine | windows, macos, linux | database, engine-lifecycle | engine-health-lifecycle, performance-liveness | high | strong | unit | 1 | 33 | 0 | Exact DB/WAL/SHM working-copy preservation, rollback on archive failure, and restart repair for crashes during the multi-file generation swap. |
| engine-focus-os | screenpipe-engine | windows, macos | engine-lifecycle, os-integration | engine-health-lifecycle, performance-liveness | medium | conditional | unit | 3 | 6 | 0 | Platform focus-tracker parsing/helpers. These files are cfg-gated and only execute on their target OS. The separately invoked harness=false tests/native_multi_monitor.rs acceptance is documented in scripts/native-test-fixtures/macos/README.md and is not counted as an automatic Rust test block. |
| engine-linux-keep-awake | screenpipe-engine | linux | engine-lifecycle | engine-health-lifecycle | high | conditional | mixed | 1 | 2 | 8 | Existing isolated-process missing/stalled bus regressions plus ignored live logind inhibitor tests. Live tests require logind and explicit execution. |
| engine-local-api-search-integration | screenpipe-engine | windows, macos, linux | local-api, db-search | local-api-search | high | strong | integration | 2 | 19 | 5 | Active /search route tests seed captured-screen-shaped OCR data into an in-memory DB and assert the HTTP response and pagination. CLI tests search sealed hybrid and legacy histories in text and JSON, and verify missing-history and descriptor diagnostics. |
| engine-meeting-privacy-sync | screenpipe-engine | windows, macos, linux | meeting, privacy, ui-events, pipes, sync | meeting-live-notes, privacy-and-redaction, accessibility-ui-events, performance-liveness | medium | strong | unit | 33 | 568 | 4 | Unit-heavy coverage for privacy filter policy, capture exclusions, UI recorder safety, pipes/live-view/structured-output helpers, sync helpers, and CLI parsing. Meeting detection moved to the engine-meeting-watcher suite. |
| engine-meeting-watcher | screenpipe-engine | windows, macos | meeting | meeting-live-notes | high | strong | mixed | 10 | 278 | 3 | Successor of src/meeting_detector.rs and src/meeting_telemetry.rs. Audio-process and UI-scan backend state machines, candidate resolution, shared telemetry, and a scored trajectory eval. ui_scan/macos.rs and ui_scan/windows.rs are cfg-gated and only execute on their target OS; both backends are null on Linux. |
| engine-retention-storage | screenpipe-engine | windows, macos, linux | storage, engine-lifecycle, performance | engine-health-lifecycle, performance-liveness | medium | strong | mixed | 4 | 29 | 0 | Local retention deletion (including lean-mode heavy-text stripping), atomic state-file replacement, and the low-disk capture monitor. |
| engine-telemetry-observability | screenpipe-engine | windows, macos, linux | engine-lifecycle, performance | engine-health-lifecycle, performance-liveness | medium | strong | unit | 9 | 45 | 0 | PostHog capture gating, telemetry context shaping, piggyback telemetry forwarding, crash-log helpers, resource monitoring, and the recording-coverage reliability metric. |
| engine-workflows | screenpipe-engine | windows, macos, linux | local-api, storage | local-api-search | high | partial | mixed | 7 | 41 | 0 | Catalog identity and persistence, revision-scoped feedback, workflow evidence and pipeline contracts, and denial of agent-granted rollout access. Does not assert live cloud discovery quality. Workflow publication orchestration deadlines and nested query backpressure are covered with virtual-time router tests. |
| filesystem-durable-sync | screenpipe-fs | macos, linux, windows | database, vision-capture, audio | capture-ocr-pipeline, audio-record-transcribe, engine-health-lifecycle | high | strong | unit | 1 | 3 | 0 | Durable flushes preserve local full-sync behavior, fall back to fsync only for macOS ENOTSUP, and propagate real I/O or fallback failures. Real SMB migration and continued recording are covered by the marked-volume integration test. |
| screen-capture-ocr-contract | screenpipe-screen | windows, macos, linux | vision-capture, ocr | capture-ocr-pipeline | high | partial | unit | 3 | 18 | 0 | Cross-platform cached-OCR unit coverage for RawCaptureResult to CaptureResult metadata, browser URL, focus state, window-to-screen OCR coordinate transformation, Tesseract output parsing, and contour-based text-region detection for the meeting OCR gate. |
| screen-capture-windowing | screenpipe-screen | windows, macos, linux | vision-capture, timeline, performance, privacy | capture-ocr-pipeline, timeline-streaming, privacy-and-redaction, performance-liveness | high | strong | mixed | 23 | 262 | 4 | Window filtering, empty-window regressions, retry policy, URL timing, monitor cache, OCR cache, snapshots, and image comparison. |
| screen-custom-ocr | screenpipe-screen | windows, macos, linux | ocr | capture-ocr-pipeline | medium | conditional | manual | 1 | 0 | 2 | Custom OCR tests are ignored by default and only contribute when explicitly run. |
| screen-macos-ocr | screenpipe-screen | macos | ocr, vision-capture | capture-ocr-pipeline | high | strong | mixed | 2 | 9 | 1 | Apple Vision OCR source/unit coverage and fixture OCR assertions. |
| screen-monitor-platform | screenpipe-screen | windows, macos, linux | vision-capture | capture-ocr-pipeline | medium | partial | unit | 8 | 85 | 10 | Per-OS monitor enumeration (Windows, macOS, Wayland/portal on Linux) and the persistent Windows.Graphics.Capture session. Each file is cfg-gated and only executes on its target OS. |
| screen-windows-ocr | screenpipe-screen | windows | ocr, vision-capture | capture-ocr-pipeline | high | partial | integration | 3 | 16 | 1 | Windows OCR fixture and STA-pool regression tests, portable bounded-worker tests, plus an ignored continuous-capture probe that requires a live desktop. Native OCR tests require an installed English recognizer. |
| sqlite-coordinator-durable-quarantine | screenpipe-sqlite-coordinator | windows, macos, linux | database, engine-lifecycle | engine-health-lifecycle, performance-liveness | high | strong | unit | 3 | 27 | 0 | Process-wide single-writer gates and manager ownership, SQLite runtime pinning, pending incident markers, fresh integrity verification, confirmed-damage quarantine, file-identity guarded admission, and crash-journal recovery. |

## File Inventory

| Suite | Crate | File | Scope | Active | Ignored | Declared |
| --- | --- | --- | --- | --- | --- | --- |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/activity_feed.rs | source | 7 | 0 | 7 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/budget.rs | source | 10 | 0 | 10 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/config.rs | source | 8 | 0 | 8 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/events.rs | source | 9 | 0 | 9 |
| a11y-linux-tree | screenpipe-a11y | src/incognito/linux.rs | source | 2 | 0 | 2 |
| a11y-macos-tree | screenpipe-a11y | src/incognito/macos.rs | source | 11 | 0 | 11 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/incognito/mod.rs | source | 7 | 0 | 7 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/incognito/titles.rs | source | 27 | 0 | 27 |
| a11y-windows-tree | screenpipe-a11y | src/incognito/windows.rs | source | 2 | 0 | 2 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/lib.rs | source | 2 | 0 | 2 |
| a11y-linux-tree | screenpipe-a11y | src/platform/linux.rs | source | 10 | 1 | 11 |
| a11y-macos-tree | screenpipe-a11y | src/platform/macos_click_attribution_e2e.rs | source | 0 | 9 | 9 |
| a11y-macos-tree | screenpipe-a11y | src/platform/macos_click_attribution_eval.rs | source | 2 | 0 | 2 |
| a11y-macos-tree | screenpipe-a11y | src/platform/macos.rs | source | 31 | 0 | 31 |
| a11y-macos-tree | screenpipe-a11y | src/platform/macos/clipboard_delivery.rs | source | 6 | 0 | 6 |
| a11y-macos-tree | screenpipe-a11y | src/platform/macos/input_focus.rs | source | 2 | 0 | 2 |
| a11y-macos-tree | screenpipe-a11y | src/platform/macos/text_buffer.rs | source | 3 | 0 | 3 |
| a11y-windows-tree | screenpipe-a11y | src/platform/retained_tree.rs | source | 12 | 0 | 12 |
| a11y-windows-tree | screenpipe-a11y | src/platform/windows_uia_tests.rs | source | 0 | 12 | 12 |
| a11y-windows-tree | screenpipe-a11y | src/platform/windows_uia.rs | source | 16 | 12 | 28 |
| a11y-windows-tree | screenpipe-a11y | src/platform/windows.rs | source | 24 | 0 | 24 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/scroll.rs | source | 15 | 0 | 15 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/tree/app_version.rs | source | 3 | 0 | 3 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/tree/cache.rs | source | 6 | 0 | 6 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/tree/electron_docs.rs | source | 17 | 0 | 17 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/tree/enhanced_mode_cache.rs | source | 15 | 0 | 15 |
| a11y-linux-tree | screenpipe-a11y | src/tree/linux_lines.rs | source | 3 | 0 | 3 |
| a11y-linux-tree | screenpipe-a11y | src/tree/linux.rs | source | 13 | 0 | 13 |
| a11y-macos-tree | screenpipe-a11y | src/tree/macos_lines.rs | source | 12 | 0 | 12 |
| a11y-macos-tree | screenpipe-a11y | src/tree/macos.rs | source | 54 | 1 | 55 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/tree/mod.rs | source | 39 | 0 | 39 |
| a11y-windows-tree | screenpipe-a11y | src/tree/windows_lines.rs | source | 2 | 0 | 2 |
| a11y-windows-tree | screenpipe-a11y | src/tree/windows_uia_deadline.rs | source | 4 | 0 | 4 |
| a11y-windows-tree | screenpipe-a11y | src/tree/windows.rs | source | 14 | 5 | 19 |
| a11y-core-tree-cross-platform | screenpipe-a11y | src/url_filter.rs | source | 20 | 0 | 20 |
| a11y-macos-tree | screenpipe-a11y | tests/e2e_obsidian.rs | integration | 0 | 3 | 3 |
| a11y-macos-tree | screenpipe-a11y | tests/e2e_tree_walker.rs | integration | 8 | 0 | 8 |
| audio-device-stream-health | screenpipe-audio | src/audio_manager/device_monitor.rs | source | 44 | 0 | 44 |
| audio-device-stream-health | screenpipe-audio | src/audio_manager/manager.rs | source | 33 | 1 | 34 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/audio_manager/meeting_piggyback.rs | source | 59 | 0 | 59 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/audio_manager/piggyback_listeners.rs | source | 2 | 0 | 2 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/audio_manager/reconciliation.rs | source | 35 | 1 | 36 |
| audio-platform-output-capture | screenpipe-audio | src/audio_manager/windows_output_follow.rs | source | 15 | 0 | 15 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/audio_manager/write_retry.rs | source | 2 | 0 | 2 |
| audio-device-stream-health | screenpipe-audio | src/core/device_detection.rs | source | 15 | 0 | 15 |
| audio-device-stream-health | screenpipe-audio | src/core/device.rs | source | 29 | 1 | 30 |
| audio-device-stream-health | screenpipe-audio | src/core/e2e_ghost_word_silent_room.rs | source | 0 | 2 | 2 |
| audio-transcription-pipeline | screenpipe-audio | src/core/engine.rs | source | 10 | 0 | 10 |
| audio-platform-output-capture | screenpipe-audio | src/core/meeting_audio/macos.rs | source | 6 | 0 | 6 |
| audio-platform-output-capture | screenpipe-audio | src/core/meeting_audio/windows.rs | source | 1 | 0 | 1 |
| audio-device-stream-health | screenpipe-audio | src/core/process_tap/counters.rs | source | 2 | 0 | 2 |
| audio-platform-output-capture | screenpipe-audio | src/core/process_tap/macos.rs | source | 28 | 1 | 29 |
| audio-platform-output-capture | screenpipe-audio | src/core/process_tap/windows.rs | source | 12 | 0 | 12 |
| audio-transcription-pipeline | screenpipe-audio | src/core/run_record_and_transcribe.rs | source | 16 | 0 | 16 |
| audio-platform-output-capture | screenpipe-audio | src/core/sck_output_watchdog.rs | source | 12 | 0 | 12 |
| audio-device-stream-health | screenpipe-audio | src/core/source_buffer.rs | source | 7 | 0 | 7 |
| audio-device-stream-health | screenpipe-audio | src/core/stream.rs | source | 14 | 1 | 15 |
| audio-device-stream-health | screenpipe-audio | src/core/vpio_process.rs | source | 4 | 2 | 6 |
| audio-device-stream-health | screenpipe-audio | src/device/device_manager.rs | source | 10 | 0 | 10 |
| audio-platform-output-capture | screenpipe-audio | src/device/vpio_health.rs | source | 5 | 0 | 5 |
| audio-device-stream-health | screenpipe-audio | src/idle_detector.rs | source | 4 | 0 | 4 |
| audio-device-stream-health | screenpipe-audio | src/lib.rs | source | 4 | 0 | 4 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/meeting_detector.rs | source | 11 | 0 | 11 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/meeting_processes.rs | source | 17 | 1 | 18 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/meeting_streaming/config.rs | source | 12 | 0 | 12 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/meeting_streaming/controller.rs | source | 22 | 0 | 22 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/meeting_streaming/deepgram_live.rs | source | 14 | 0 | 14 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/meeting_streaming/selected_engine.rs | source | 4 | 0 | 4 |
| audio-device-stream-health | screenpipe-audio | src/metrics.rs | source | 2 | 0 | 2 |
| audio-models-filtering | screenpipe-audio | src/models/download.rs | source | 5 | 3 | 8 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/segmentation/segmentation_manager.rs | source | 2 | 0 | 2 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/speaker/embedding_manager.rs | source | 10 | 0 | 10 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/speaker/embedding.rs | source | 1 | 2 | 3 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/speaker/identify_gate.rs | source | 7 | 0 | 7 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/speaker/mod.rs | source | 14 | 1 | 15 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/speaker/models.rs | source | 3 | 0 | 3 |
| audio-meetings-speakers-dedup | screenpipe-audio | src/speaker/segment.rs | source | 3 | 0 | 3 |
| audio-transcription-pipeline | screenpipe-audio | src/transcription/deepgram/batch.rs | source | 11 | 0 | 11 |
| audio-transcription-pipeline | screenpipe-audio | src/transcription/deepgram/mod.rs | source | 1 | 0 | 1 |
| audio-transcription-pipeline | screenpipe-audio | src/transcription/engine.rs | source | 6 | 1 | 7 |
| audio-transcription-pipeline | screenpipe-audio | src/transcription/handle_new_transcript.rs | source | 6 | 0 | 6 |
| audio-transcription-pipeline | screenpipe-audio | src/transcription/openai_compatible/batch.rs | source | 12 | 0 | 12 |
| audio-windows-parakeet-provider | screenpipe-audio | src/transcription/parakeet_windows.rs | source | 6 | 0 | 6 |
| audio-transcription-pipeline | screenpipe-audio | src/transcription/text_utils.rs | source | 8 | 0 | 8 |
| audio-transcription-pipeline | screenpipe-audio | src/transcription/transcription_result.rs | source | 10 | 0 | 10 |
| audio-transcription-pipeline | screenpipe-audio | src/transcription/whisper/batch.rs | source | 4 | 0 | 4 |
| audio-transcription-pipeline | screenpipe-audio | src/transcription/whisper/detect_language.rs | source | 4 | 0 | 4 |
| audio-transcription-pipeline | screenpipe-audio | src/utils/audio/convert.rs | source | 8 | 0 | 8 |
| audio-models-filtering | screenpipe-audio | src/utils/audio/music_detection.rs | source | 6 | 0 | 6 |
| audio-transcription-pipeline | screenpipe-audio | src/utils/audio/resample.rs | source | 11 | 0 | 11 |
| audio-transcription-pipeline | screenpipe-audio | src/utils/ffmpeg.rs | source | 4 | 1 | 5 |
| audio-models-filtering | screenpipe-audio | src/utils/ort_watchdog.rs | source | 3 | 0 | 3 |
| audio-transcription-pipeline | screenpipe-audio | tests/accuracy_test.rs | integration | 0 | 1 | 1 |
| audio-pipeline-benchmarks | screenpipe-audio | tests/audio_pipeline_benchmark/audio_fixtures.rs | integration | 6 | 0 | 6 |
| audio-pipeline-benchmarks | screenpipe-audio | tests/audio_pipeline_benchmark/cross_device_benchmark.rs | integration | 1 | 1 | 2 |
| audio-pipeline-benchmarks | screenpipe-audio | tests/audio_pipeline_benchmark/ground_truth.rs | integration | 2 | 0 | 2 |
| audio-pipeline-benchmarks | screenpipe-audio | tests/audio_pipeline_benchmark/meeting_benchmark.rs | integration | 3 | 1 | 4 |
| audio-pipeline-benchmarks | screenpipe-audio | tests/audio_pipeline_benchmark/pipeline_benchmark.rs | integration | 1 | 2 | 3 |
| audio-pipeline-benchmarks | screenpipe-audio | tests/audio_pipeline_benchmark/quality_regression.rs | integration | 3 | 4 | 7 |
| audio-pipeline-benchmarks | screenpipe-audio | tests/audio_pipeline_benchmark/smart_mode_benchmark.rs | integration | 4 | 1 | 5 |
| audio-pipeline-benchmarks | screenpipe-audio | tests/audio_pipeline_benchmark/vad_benchmark.rs | integration | 2 | 3 | 5 |
| audio-transcription-pipeline | screenpipe-audio | tests/batch_deferral_test.rs | integration | 21 | 0 | 21 |
| audio-device-stream-health | screenpipe-audio | tests/bluetooth_gap_hallucination_test.rs | integration | 1 | 2 | 3 |
| audio-device-stream-health | screenpipe-audio | tests/channel_lag_test.rs | integration | 3 | 0 | 3 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/continuous_recall_stress_test.rs | integration | 2 | 3 | 5 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/continuous_recall_test.rs | integration | 9 | 1 | 10 |
| audio-transcription-pipeline | screenpipe-audio | tests/core_tests.rs | integration | 1 | 6 | 7 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/dedup_benchmark/fixtures.rs | integration | 3 | 0 | 3 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/dedup_benchmark/integration.rs | integration | 12 | 0 | 12 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/dedup_benchmark/metrics.rs | integration | 3 | 0 | 3 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/dedup_benchmark/scenarios.rs | integration | 10 | 0 | 10 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/dedup_benchmark/simulation.rs | integration | 3 | 0 | 3 |
| audio-models-filtering | screenpipe-audio | tests/hf_tls_test.rs | integration | 0 | 2 | 2 |
| audio-models-filtering | screenpipe-audio | tests/music_detection_real.rs | integration | 6 | 0 | 6 |
| audio-models-filtering | screenpipe-audio | tests/onnx_model_test.rs | integration | 0 | 5 | 5 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/overlap_dedup_test.rs | integration | 16 | 0 | 16 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/speaker_identification.rs | integration | 2 | 1 | 3 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/speaker_identity_gate_real_audio_test.rs | integration | 0 | 4 | 4 |
| audio-meetings-speakers-dedup | screenpipe-audio | tests/speaker_identity_gate_test.rs | integration | 11 | 0 | 11 |
| audio-pipeline-benchmarks | screenpipe-audio | tests/vad_frame_continuity_test.rs | integration | 9 | 1 | 10 |
| audio-min-speech-ratio-gate | screenpipe-audio | tests/vad_min_speech_ratio_gate_test.rs | integration | 1 | 0 | 1 |
| db-runtime-reliability | screenpipe-db | src/cancellable_query.rs | source | 2 | 0 | 2 |
| db-timeline-frames | screenpipe-db | src/db/activity_ledger.rs | source | 5 | 0 | 5 |
| db-accessibility-ui-events | screenpipe-db | src/db/elements.rs | source | 5 | 0 | 5 |
| db-timeline-frames | screenpipe-db | src/db/feedback.rs | source | 2 | 0 | 2 |
| db-timeline-frames | screenpipe-db | src/db/maintenance.rs | source | 9 | 1 | 10 |
| db-timeline-frames | screenpipe-db | src/db/planner_stats_tests.rs | source | 6 | 0 | 6 |
| db-timeline-frames | screenpipe-db | src/db/semantic.rs | source | 1 | 0 | 1 |
| db-timeline-frames | screenpipe-db | src/db/setup.rs | source | 10 | 0 | 10 |
| db-timeline-frames | screenpipe-db | src/db/source_identity.rs | source | 3 | 0 | 3 |
| db-search-indexing | screenpipe-db | src/db/starred.rs | source | 2 | 0 | 2 |
| db-timeline-frames | screenpipe-db | src/db/tests.rs | source | 26 | 1 | 27 |
| db-timeline-frames | screenpipe-db | src/db/truncation_tests.rs | source | 1 | 0 | 1 |
| db-runtime-reliability | screenpipe-db | src/failpoint_vfs.rs | source | 4 | 0 | 4 |
| db-runtime-reliability | screenpipe-db | src/recovery.rs | source | 5 | 0 | 5 |
| db-runtime-reliability | screenpipe-db | src/sqlite_error.rs | source | 7 | 0 | 7 |
| db-timeline-frames | screenpipe-db | src/storage/bulk/elements/lifecycle.rs | source | 2 | 0 | 2 |
| db-timeline-frames | screenpipe-db | src/storage/bulk/tests.rs | source | 13 | 0 | 13 |
| db-timeline-frames | screenpipe-db | src/storage/diagnostics.rs | source | 7 | 0 | 7 |
| db-timeline-frames | screenpipe-db | src/storage/lifecycle.rs | source | 3 | 1 | 4 |
| db-timeline-frames | screenpipe-db | src/storage/mod.rs | source | 2 | 1 | 3 |
| db-timeline-frames | screenpipe-db | src/storage/parity.rs | source | 2 | 0 | 2 |
| db-runtime-reliability | screenpipe-db | src/storage/read_schema.rs | source | 1 | 0 | 1 |
| db-runtime-reliability | screenpipe-db | src/storage/reader.rs | source | 7 | 0 | 7 |
| db-timeline-frames | screenpipe-db | src/storage/reclaim.rs | source | 3 | 1 | 4 |
| db-timeline-frames | screenpipe-db | src/storage/schema.rs | source | 3 | 1 | 4 |
| db-timeline-frames | screenpipe-db | src/storage/sealing.rs | source | 1 | 0 | 1 |
| db-search-indexing | screenpipe-db | src/text_normalizer.rs | source | 19 | 0 | 19 |
| db-search-indexing | screenpipe-db | src/text_similarity.rs | source | 20 | 0 | 20 |
| db-timeline-frames | screenpipe-db | src/types.rs | source | 3 | 0 | 3 |
| db-timeline-frames | screenpipe-db | src/write_queue.rs | source | 37 | 0 | 37 |
| db-search-indexing | screenpipe-db | tests/accessibility_late_materialization_test.rs | integration | 2 | 0 | 2 |
| db-audio-meetings-speakers | screenpipe-db | tests/audio_duplicate_test.rs | integration | 13 | 0 | 13 |
| db-audio-meetings-speakers | screenpipe-db | tests/audio_search_speaker_join_test.rs | integration | 1 | 0 | 1 |
| db-audio-meetings-speakers | screenpipe-db | tests/audio_segment_search_test.rs | integration | 1 | 0 | 1 |
| db-timeline-frames | screenpipe-db | tests/bulk_storage.rs | integration | 8 | 0 | 8 |
| db-runtime-reliability | screenpipe-db | tests/cancellable_query_test.rs | integration | 3 | 0 | 3 |
| db-runtime-reliability | screenpipe-db | tests/cancellation_performance_bench.rs | integration | 0 | 1 | 1 |
| db-audio-meetings-speakers | screenpipe-db | tests/chunk_outcome_test.rs | integration | 14 | 0 | 14 |
| db-runtime-reliability | screenpipe-db | tests/close_severs_connections_test.rs | integration | 5 | 0 | 5 |
| db-audio-meetings-speakers | screenpipe-db | tests/continuous_audio_recall_test.rs | integration | 9 | 3 | 12 |
| db-accessibility-ui-events | screenpipe-db | tests/db_config_test.rs | integration | 5 | 0 | 5 |
| db-timeline-frames | screenpipe-db | tests/db.rs | integration | 42 | 0 | 42 |
| db-accessibility-ui-events | screenpipe-db | tests/display_layout_test.rs | integration | 4 | 0 | 4 |
| db-timeline-frames | screenpipe-db | tests/element_pagination.rs | integration | 2 | 0 | 2 |
| db-timeline-frames | screenpipe-db | tests/evict_media_null_chunk_test.rs | integration | 2 | 0 | 2 |
| db-timeline-frames | screenpipe-db | tests/frame_offset_sync_test.rs | integration | 6 | 0 | 6 |
| db-search-indexing | screenpipe-db | tests/fts_contention_test.rs | integration | 4 | 0 | 4 |
| db-search-indexing | screenpipe-db | tests/fts_dots_test.rs | integration | 13 | 0 | 13 |
| db-accessibility-ui-events | screenpipe-db | tests/heavy_read_test.rs | integration | 0 | 2 | 2 |
| db-runtime-reliability | screenpipe-db | tests/hybrid_recovery.rs | integration | 1 | 0 | 1 |
| db-timeline-frames | screenpipe-db | tests/hybrid_storage.rs | integration | 25 | 4 | 29 |
| db-timeline-frames | screenpipe-db | tests/in_place_migration.rs | integration | 19 | 5 | 24 |
| db-search-indexing | screenpipe-db | tests/keyword_search_accessibility_test.rs | integration | 7 | 0 | 7 |
| db-search-indexing | screenpipe-db | tests/keyword_search_order_test.rs | integration | 3 | 0 | 3 |
| db-timeline-frames | screenpipe-db | tests/live_coverage_marker_test.rs | integration | 7 | 0 | 7 |
| db-audio-meetings-speakers | screenpipe-db | tests/meeting_context_test.rs | integration | 1 | 0 | 1 |
| db-audio-meetings-speakers | screenpipe-db | tests/meeting_end_generation_test.rs | integration | 1 | 0 | 1 |
| db-audio-meetings-speakers | screenpipe-db | tests/meeting_end_reason_test.rs | integration | 11 | 0 | 11 |
| db-audio-meetings-speakers | screenpipe-db | tests/meeting_playback_regression_test.rs | integration | 2 | 0 | 2 |
| db-audio-meetings-speakers | screenpipe-db | tests/meeting_transcript_dedup_test.rs | integration | 7 | 0 | 7 |
| db-runtime-reliability | screenpipe-db | tests/memory_pressure_test.rs | integration | 0 | 2 | 2 |
| db-audio-meetings-speakers | screenpipe-db | tests/merge_meetings_missing_id_test.rs | integration | 3 | 0 | 3 |
| db-timeline-frames | screenpipe-db | tests/migration_foreign_keys.rs | integration | 2 | 0 | 2 |
| db-timeline-frames | screenpipe-db | tests/migration_source_recovery.rs | integration | 11 | 0 | 11 |
| db-runtime-reliability | screenpipe-db | tests/multi_pool_wal_parity_test.rs | integration | 3 | 0 | 3 |
| db-accessibility-ui-events | screenpipe-db | tests/ocr_elements_bulk_test.rs | integration | 4 | 0 | 4 |
| db-accessibility-ui-events | screenpipe-db | tests/on_screen_filter_test.rs | integration | 5 | 0 | 5 |
| db-timeline-frames | screenpipe-db | tests/orphan_chunk_null_poisoning_test.rs | integration | 7 | 0 | 7 |
| db-audio-meetings-speakers | screenpipe-db | tests/output_audio_liveness_test.rs | integration | 8 | 0 | 8 |
| db-search-indexing | screenpipe-db | tests/output_search_test.rs | integration | 9 | 0 | 9 |
| db-timeline-frames | screenpipe-db | tests/outputs_saf_test.rs | integration | 5 | 0 | 5 |
| db-runtime-reliability | screenpipe-db | tests/physical_disk_full_vm_test.rs | integration | 0 | 1 | 1 |
| db-runtime-reliability | screenpipe-db | tests/quarantine_self_heal_test.rs | integration | 8 | 0 | 8 |
| db-search-indexing | screenpipe-db | tests/query_plan_test.rs | integration | 19 | 0 | 19 |
| db-timeline-frames | screenpipe-db | tests/range_export_frame_sources_test.rs | integration | 3 | 0 | 3 |
| db-search-indexing | screenpipe-db | tests/search_issue_4474_bench.rs | integration | 0 | 1 | 1 |
| db-search-indexing | screenpipe-db | tests/search_ocr_snapshot_test.rs | integration | 4 | 0 | 4 |
| db-timeline-frames | screenpipe-db | tests/semantic_storage_test.rs | integration | 13 | 0 | 13 |
| db-audio-meetings-speakers | screenpipe-db | tests/single_open_meeting_invariant_test.rs | integration | 3 | 0 | 3 |
| db-timeline-frames | screenpipe-db | tests/snapshot_compaction_test.rs | integration | 4 | 0 | 4 |
| db-audio-meetings-speakers | screenpipe-db | tests/speaker_benchmark.rs | integration | 0 | 1 | 1 |
| db-audio-meetings-speakers | screenpipe-db | tests/speaker_delete_test.rs | integration | 3 | 0 | 3 |
| db-audio-meetings-speakers | screenpipe-db | tests/speaker_identity_eval.rs | integration | 4 | 0 | 4 |
| db-audio-meetings-speakers | screenpipe-db | tests/speaker_reassignment_test.rs | integration | 30 | 0 | 30 |
| db-runtime-reliability | screenpipe-db | tests/sqlite_architecture_invariants_test.rs | integration | 2 | 0 | 2 |
| db-runtime-reliability | screenpipe-db | tests/sqlite_runtime_version.rs | integration | 1 | 0 | 1 |
| db-timeline-frames | screenpipe-db | tests/storage_compaction.rs | integration | 4 | 2 | 6 |
| db-runtime-reliability | screenpipe-db | tests/storage_snapshots.rs | integration | 5 | 0 | 5 |
| db-timeline-frames | screenpipe-db | tests/storage_staging_drain.rs | integration | 7 | 1 | 8 |
| db-timeline-frames | screenpipe-db | tests/suggestions_frames_table_test.rs | integration | 3 | 0 | 3 |
| db-search-indexing | screenpipe-db | tests/tag_autocomplete_query_test.rs | integration | 5 | 1 | 6 |
| db-search-indexing | screenpipe-db | tests/tag_filter_bench.rs | integration | 0 | 2 | 2 |
| db-timeline-frames | screenpipe-db | tests/timeline_frameless_audio_test.rs | integration | 6 | 0 | 6 |
| db-audio-meetings-speakers | screenpipe-db | tests/timeline_live_meeting_index_test.rs | integration | 2 | 0 | 2 |
| db-audio-meetings-speakers | screenpipe-db | tests/timeline_live_meeting_test.rs | integration | 14 | 0 | 14 |
| db-timeline-frames | screenpipe-db | tests/timeline_parquet_test.rs | integration | 1 | 0 | 1 |
| db-timeline-frames | screenpipe-db | tests/timeline_performance_test.rs | integration | 11 | 1 | 12 |
| db-accessibility-ui-events | screenpipe-db | tests/ui_events_batch_test.rs | integration | 5 | 0 | 5 |
| db-audio-meetings-speakers | screenpipe-db | tests/untranscribed_chunks_test.rs | integration | 16 | 0 | 16 |
| db-runtime-reliability | screenpipe-db | tests/wal_chaos_e2e_test.rs | integration | 1 | 3 | 4 |
| engine-api-routes | screenpipe-engine | src/activity_ledger.rs | source | 6 | 0 | 6 |
| engine-api-routes | screenpipe-engine | src/agent_chats.rs | source | 3 | 0 | 3 |
| engine-api-routes | screenpipe-engine | src/agent_profile.rs | source | 4 | 0 | 4 |
| engine-api-routes | screenpipe-engine | src/agent_skills.rs | source | 4 | 0 | 4 |
| engine-telemetry-observability | screenpipe-engine | src/analytics.rs | source | 5 | 0 | 5 |
| engine-retention-storage | screenpipe-engine | src/atomic_file.rs | source | 4 | 0 | 4 |
| engine-api-routes | screenpipe-engine | src/auth_key.rs | source | 8 | 0 | 8 |
| engine-config-lifecycle | screenpipe-engine | src/bin/screenpipe-engine.rs | source | 4 | 0 | 4 |
| engine-meeting-privacy-sync | screenpipe-engine | src/calendar_speaker_id.rs | source | 41 | 0 | 41 |
| engine-meeting-privacy-sync | screenpipe-engine | src/capture_exclusions.rs | source | 7 | 0 | 7 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/agent.rs | source | 50 | 0 | 50 |
| engine-db-recovery-cli | screenpipe-engine | src/cli/db.rs | source | 33 | 0 | 33 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/install.rs | source | 4 | 0 | 4 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/login.rs | source | 1 | 0 | 1 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/mod.rs | source | 58 | 0 | 58 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/presets.rs | source | 9 | 0 | 9 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/profile.rs | source | 3 | 0 | 3 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/search.rs | source | 7 | 0 | 7 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/service.rs | source | 5 | 0 | 5 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/status.rs | source | 11 | 0 | 11 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/store_file.rs | source | 12 | 0 | 12 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/team_pipes.rs | source | 5 | 0 | 5 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/team_skills.rs | source | 2 | 0 | 2 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/team.rs | source | 17 | 0 | 17 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cli/view.rs | source | 2 | 0 | 2 |
| engine-meeting-privacy-sync | screenpipe-engine | src/cloud_search.rs | source | 3 | 0 | 3 |
| engine-capture-timeline | screenpipe-engine | src/compaction_encoder.rs | source | 8 | 0 | 8 |
| engine-meeting-privacy-sync | screenpipe-engine | src/connections_api.rs | source | 100 | 0 | 100 |
| engine-telemetry-observability | screenpipe-engine | src/crash_log.rs | source | 4 | 0 | 4 |
| engine-retention-storage | screenpipe-engine | src/disk_pressure.rs | source | 11 | 0 | 11 |
| engine-meeting-privacy-sync | screenpipe-engine | src/drm_detector.rs | source | 22 | 2 | 24 |
| engine-capture-timeline | screenpipe-engine | src/event_driven_capture.rs | source | 105 | 1 | 106 |
| engine-meeting-privacy-sync | screenpipe-engine | src/external_memory_sync.rs | source | 13 | 0 | 13 |
| engine-capture-timeline | screenpipe-engine | src/focus_aware_controller.rs | source | 15 | 0 | 15 |
| engine-focus-os | screenpipe-engine | src/focus_tracker/darwin.rs | source | 3 | 0 | 3 |
| engine-focus-os | screenpipe-engine | src/focus_tracker/windows.rs | source | 1 | 0 | 1 |
| engine-capture-timeline | screenpipe-engine | src/frame_linker_actor.rs | source | 2 | 0 | 2 |
| engine-capture-timeline | screenpipe-engine | src/frame_linker.rs | source | 10 | 0 | 10 |
| engine-capture-timeline | screenpipe-engine | src/hd_recorder.rs | source | 13 | 0 | 13 |
| engine-config-lifecycle | screenpipe-engine | src/health_identity.rs | source | 4 | 0 | 4 |
| engine-capture-timeline | screenpipe-engine | src/high_fps_controller.rs | source | 29 | 0 | 29 |
| engine-api-routes | screenpipe-engine | src/history_access.rs | source | 4 | 0 | 4 |
| engine-capture-timeline | screenpipe-engine | src/hot_frame_cache.rs | source | 4 | 0 | 4 |
| engine-meeting-privacy-sync | screenpipe-engine | src/live_views.rs | source | 17 | 0 | 17 |
| engine-api-routes | screenpipe-engine | src/local_chat.rs | source | 5 | 0 | 5 |
| engine-config-lifecycle | screenpipe-engine | src/logging.rs | source | 18 | 0 | 18 |
| engine-meeting-privacy-sync | screenpipe-engine | src/mcp_call.rs | source | 2 | 0 | 2 |
| engine-meeting-privacy-sync | screenpipe-engine | src/mcp_servers_api.rs | source | 19 | 0 | 19 |
| engine-meeting-privacy-sync | screenpipe-engine | src/meeting_export.rs | source | 8 | 1 | 9 |
| engine-api-routes | screenpipe-engine | src/meeting_summary/extract.rs | source | 9 | 0 | 9 |
| engine-api-routes | screenpipe-engine | src/meeting_summary/finalizer.rs | source | 9 | 0 | 9 |
| engine-api-routes | screenpipe-engine | src/meeting_summary/notes.rs | source | 6 | 0 | 6 |
| engine-api-routes | screenpipe-engine | src/meeting_voices.rs | source | 4 | 1 | 5 |
| engine-meeting-watcher | screenpipe-engine | src/meeting_watcher/audio_process/resolve.rs | source | 6 | 0 | 6 |
| engine-meeting-watcher | screenpipe-engine | src/meeting_watcher/audio_process/state.rs | source | 2 | 0 | 2 |
| engine-meeting-watcher | screenpipe-engine | src/meeting_watcher/audio_process/tests.rs | source | 117 | 0 | 117 |
| engine-meeting-watcher | screenpipe-engine | src/meeting_watcher/mod.rs | source | 2 | 0 | 2 |
| engine-meeting-watcher | screenpipe-engine | src/meeting_watcher/shared/events.rs | source | 2 | 0 | 2 |
| engine-meeting-watcher | screenpipe-engine | src/meeting_watcher/shared/telemetry.rs | source | 7 | 0 | 7 |
| engine-meeting-watcher | screenpipe-engine | src/meeting_watcher/ui_scan/macos.rs | source | 2 | 2 | 4 |
| engine-meeting-watcher | screenpipe-engine | src/meeting_watcher/ui_scan/tests.rs | source | 138 | 0 | 138 |
| engine-meeting-watcher | screenpipe-engine | src/meeting_watcher/ui_scan/windows.rs | source | 0 | 1 | 1 |
| engine-config-lifecycle | screenpipe-engine | src/permission_monitor.rs | source | 1 | 0 | 1 |
| engine-telemetry-observability | screenpipe-engine | src/piggyback_telemetry.rs | source | 1 | 0 | 1 |
| engine-workflows | screenpipe-engine | src/pipe_permissions_middleware.rs | source | 7 | 0 | 7 |
| engine-meeting-privacy-sync | screenpipe-engine | src/pipe_store.rs | source | 34 | 0 | 34 |
| engine-api-routes | screenpipe-engine | src/pipe_stream.rs | source | 8 | 0 | 8 |
| engine-meeting-privacy-sync | screenpipe-engine | src/pipes_api.rs | source | 15 | 0 | 15 |
| engine-linux-keep-awake | screenpipe-engine | src/power/awake_tests.rs | source | 2 | 8 | 10 |
| engine-config-lifecycle | screenpipe-engine | src/power/manager.rs | source | 2 | 0 | 2 |
| engine-config-lifecycle | screenpipe-engine | src/power/monitor.rs | source | 3 | 0 | 3 |
| engine-config-lifecycle | screenpipe-engine | src/power/profile.rs | source | 24 | 0 | 24 |
| engine-meeting-privacy-sync | screenpipe-engine | src/privacy_filter.rs | source | 4 | 1 | 5 |
| engine-focus-os | screenpipe-engine | src/process_priority.rs | source | 2 | 0 | 2 |
| engine-meeting-privacy-sync | screenpipe-engine | src/qualified_value.rs | source | 1 | 0 | 1 |
| engine-config-lifecycle | screenpipe-engine | src/recording_config.rs | source | 19 | 0 | 19 |
| engine-telemetry-observability | screenpipe-engine | src/recording_coverage.rs | source | 5 | 0 | 5 |
| engine-config-lifecycle | screenpipe-engine | src/recording_detail.rs | source | 6 | 0 | 6 |
| engine-api-routes | screenpipe-engine | src/recording_stream.rs | source | 2 | 0 | 2 |
| engine-telemetry-observability | screenpipe-engine | src/resource_monitor.rs | source | 7 | 0 | 7 |
| engine-telemetry-observability | screenpipe-engine | src/resource_summary.rs | source | 3 | 0 | 3 |
| engine-retention-storage | screenpipe-engine | src/retention.rs | source | 10 | 0 | 10 |
| engine-api-routes | screenpipe-engine | src/routes/activity_ledger.rs | source | 5 | 0 | 5 |
| engine-api-routes | screenpipe-engine | src/routes/activity_summary_hybrid_tests.rs | source | 1 | 1 | 2 |
| engine-api-routes | screenpipe-engine | src/routes/activity_summary_key_text_tests.rs | source | 3 | 1 | 4 |
| engine-api-routes | screenpipe-engine | src/routes/activity_summary.rs | source | 72 | 0 | 72 |
| engine-api-routes | screenpipe-engine | src/routes/artifacts.rs | source | 37 | 0 | 37 |
| engine-api-routes | screenpipe-engine | src/routes/connect_broker.rs | source | 1 | 0 | 1 |
| engine-api-routes | screenpipe-engine | src/routes/content.rs | source | 13 | 0 | 13 |
| engine-api-routes | screenpipe-engine | src/routes/data_sync_proxy.rs | source | 1 | 0 | 1 |
| engine-api-routes | screenpipe-engine | src/routes/data.rs | source | 2 | 0 | 2 |
| engine-api-routes | screenpipe-engine | src/routes/elements.rs | source | 25 | 1 | 26 |
| engine-api-routes | screenpipe-engine | src/routes/frames.rs | source | 12 | 1 | 13 |
| engine-api-routes | screenpipe-engine | src/routes/health.rs | source | 60 | 0 | 60 |
| engine-api-routes | screenpipe-engine | src/routes/live_views.rs | source | 1 | 0 | 1 |
| engine-api-routes | screenpipe-engine | src/routes/meeting_summary_status.rs | source | 11 | 0 | 11 |
| engine-api-routes | screenpipe-engine | src/routes/meetings.rs | source | 7 | 0 | 7 |
| engine-api-routes | screenpipe-engine | src/routes/memories.rs | source | 6 | 0 | 6 |
| engine-api-routes | screenpipe-engine | src/routes/pipe_store.rs | source | 5 | 0 | 5 |
| engine-api-routes | screenpipe-engine | src/routes/privacy_release.rs | source | 2 | 0 | 2 |
| engine-api-routes | screenpipe-engine | src/routes/request_origin.rs | source | 2 | 0 | 2 |
| engine-api-routes | screenpipe-engine | src/routes/response_format.rs | source | 6 | 0 | 6 |
| engine-api-routes | screenpipe-engine | src/routes/retranscribe.rs | source | 4 | 0 | 4 |
| engine-api-routes | screenpipe-engine | src/routes/search.rs | source | 29 | 0 | 29 |
| engine-api-routes | screenpipe-engine | src/routes/semantic.rs | source | 2 | 0 | 2 |
| engine-api-routes | screenpipe-engine | src/routes/speakers.rs | source | 4 | 0 | 4 |
| engine-api-routes | screenpipe-engine | src/routes/starred.rs | source | 1 | 0 | 1 |
| engine-api-routes | screenpipe-engine | src/routes/streaming.rs | source | 23 | 0 | 23 |
| engine-api-routes | screenpipe-engine | src/routes/structured_outputs.rs | source | 1 | 0 | 1 |
| engine-api-routes | screenpipe-engine | src/routes/time.rs | source | 12 | 0 | 12 |
| engine-api-routes | screenpipe-engine | src/routes/timezone.rs | source | 8 | 0 | 8 |
| engine-api-routes | screenpipe-engine | src/routes/websocket.rs | source | 5 | 0 | 5 |
| engine-workflows | screenpipe-engine | src/routes/workflow_catalog.rs | source | 7 | 0 | 7 |
| engine-workflows | screenpipe-engine | src/routes/workflow_edits.rs | source | 16 | 0 | 16 |
| engine-workflows | screenpipe-engine | src/routes/workflow_pipeline.rs | source | 4 | 0 | 4 |
| engine-workflows | screenpipe-engine | src/routes/workflows.rs | source | 3 | 0 | 3 |
| engine-config-lifecycle | screenpipe-engine | src/schedule_monitor.rs | source | 8 | 0 | 8 |
| engine-api-routes | screenpipe-engine | src/search_only.rs | source | 2 | 0 | 2 |
| engine-capture-timeline | screenpipe-engine | src/semantic_worker.rs | source | 12 | 0 | 12 |
| engine-api-routes | screenpipe-engine | src/server.rs | source | 13 | 0 | 13 |
| engine-config-lifecycle | screenpipe-engine | src/sleep_monitor.rs | source | 12 | 1 | 13 |
| engine-capture-timeline | screenpipe-engine | src/snapshot_compaction.rs | source | 21 | 0 | 21 |
| engine-meeting-privacy-sync | screenpipe-engine | src/structured_outputs.rs | source | 8 | 0 | 8 |
| engine-meeting-privacy-sync | screenpipe-engine | src/sync_api.rs | source | 13 | 0 | 13 |
| engine-meeting-privacy-sync | screenpipe-engine | src/sync_provider.rs | source | 4 | 0 | 4 |
| engine-telemetry-observability | screenpipe-engine | src/telemetry_context.rs | source | 8 | 0 | 8 |
| engine-telemetry-observability | screenpipe-engine | src/telemetry_reporting.rs | source | 10 | 0 | 10 |
| engine-telemetry-observability | screenpipe-engine | src/telemetry_tasks.rs | source | 2 | 0 | 2 |
| engine-meeting-privacy-sync | screenpipe-engine | src/ui_recorder.rs | source | 68 | 0 | 68 |
| engine-capture-timeline | screenpipe-engine | src/video_cache.rs | source | 4 | 0 | 4 |
| engine-capture-timeline | screenpipe-engine | src/video_utils.rs | source | 12 | 0 | 12 |
| engine-capture-timeline | screenpipe-engine | src/vision_manager/manager.rs | source | 12 | 0 | 12 |
| engine-capture-timeline | screenpipe-engine | src/vision_manager/monitor_watcher.rs | source | 28 | 0 | 28 |
| engine-capture-timeline | screenpipe-engine | src/visual_probe.rs | source | 4 | 1 | 5 |
| engine-meeting-privacy-sync | screenpipe-engine | src/workflow_classifier.rs | source | 3 | 0 | 3 |
| engine-capture-timeline | screenpipe-engine | tests/audio_vision_integration_test.rs | integration | 0 | 1 | 1 |
| engine-local-api-search-integration | screenpipe-engine | tests/cli_search_storage.rs | integration | 4 | 0 | 4 |
| engine-capture-timeline | screenpipe-engine | tests/compaction_encoder_test.rs | integration | 3 | 0 | 3 |
| engine-config-lifecycle | screenpipe-engine | tests/consumer_sleep_test.rs | integration | 5 | 0 | 5 |
| engine-local-api-search-integration | screenpipe-engine | tests/endpoint_test.rs | integration | 15 | 5 | 20 |
| engine-capture-timeline | screenpipe-engine | tests/first_frames_test.rs | integration | 0 | 4 | 4 |
| engine-capture-timeline | screenpipe-engine | tests/frame_extraction_test.rs | integration | 1 | 5 | 6 |
| engine-capture-timeline | screenpipe-engine | tests/frame_linker_actor_integration.rs | integration | 7 | 0 | 7 |
| engine-capture-timeline | screenpipe-engine | tests/frame_locator_test.rs | integration | 6 | 0 | 6 |
| engine-config-lifecycle | screenpipe-engine | tests/health_debounce_test.rs | integration | 21 | 0 | 21 |
| engine-meeting-watcher | screenpipe-engine | tests/meeting_detection_eval.rs | integration | 2 | 0 | 2 |
| engine-retention-storage | screenpipe-engine | tests/retention_lean_test.rs | integration | 4 | 0 | 4 |
| engine-api-routes | screenpipe-engine | tests/router_contract_test.rs | integration | 3 | 0 | 3 |
| engine-api-routes | screenpipe-engine | tests/storage_compaction_api.rs | integration | 0 | 1 | 1 |
| engine-capture-timeline | screenpipe-engine | tests/stream_frames_test.rs | integration | 2 | 5 | 7 |
| engine-api-routes | screenpipe-engine | tests/tags_test.rs | integration | 5 | 0 | 5 |
| engine-capture-timeline | screenpipe-engine | tests/timeline_refresh_bug_test.rs | integration | 16 | 0 | 16 |
| engine-api-routes | screenpipe-engine | tests/transcribe_test.rs | integration | 5 | 1 | 6 |
| engine-capture-timeline | screenpipe-engine | tests/video_cache_test.rs | integration | 0 | 8 | 8 |
| engine-capture-timeline | screenpipe-engine | tests/video_utils_test.rs | integration | 1 | 3 | 4 |
| engine-api-routes | screenpipe-engine | tests/websockets_test.rs | integration | 0 | 1 | 1 |
| engine-workflows | screenpipe-engine | tests/workflow_catalog_contract_test.rs | integration | 2 | 0 | 2 |
| engine-workflows | screenpipe-engine | tests/workflow_timing_e2e.rs | integration | 2 | 0 | 2 |
| filesystem-durable-sync | screenpipe-fs | src/lib.rs | source | 3 | 0 | 3 |
| screen-macos-ocr | screenpipe-screen | src/apple.rs | source | 7 | 1 | 8 |
| screen-capture-windowing | screenpipe-screen | src/browser_utils/macos.rs | source | 2 | 0 | 2 |
| screen-capture-windowing | screenpipe-screen | src/browser_utils/mod.rs | source | 13 | 0 | 13 |
| screen-capture-windowing | screenpipe-screen | src/capture_access.rs | source | 3 | 0 | 3 |
| screen-capture-windowing | screenpipe-screen | src/capture_screenshot_by_window.rs | source | 72 | 0 | 72 |
| screen-capture-ocr-contract | screenpipe-screen | src/core.rs | source | 1 | 0 | 1 |
| screen-capture-windowing | screenpipe-screen | src/frame_comparison.rs | source | 16 | 0 | 16 |
| screen-capture-windowing | screenpipe-screen | src/metrics.rs | source | 17 | 0 | 17 |
| screen-windows-ocr | screenpipe-screen | src/microsoft.rs | source | 10 | 0 | 10 |
| screen-capture-windowing | screenpipe-screen | src/monitor.rs | source | 6 | 1 | 7 |
| screen-monitor-platform | screenpipe-screen | src/monitor/linux_portal_dbus_tests.rs | source | 1 | 1 | 2 |
| screen-monitor-platform | screenpipe-screen | src/monitor/linux_portal_token.rs | source | 15 | 0 | 15 |
| screen-monitor-platform | screenpipe-screen | src/monitor/linux_portal.rs | source | 17 | 0 | 17 |
| screen-monitor-platform | screenpipe-screen | src/monitor/linux_wayland.rs | source | 5 | 0 | 5 |
| screen-monitor-platform | screenpipe-screen | src/monitor/macos.rs | source | 22 | 2 | 24 |
| screen-monitor-platform | screenpipe-screen | src/monitor/windows.rs | source | 4 | 3 | 7 |
| screen-capture-windowing | screenpipe-screen | src/ocr_cache.rs | source | 15 | 0 | 15 |
| screen-windows-ocr | screenpipe-screen | src/ocr_worker.rs | source | 3 | 0 | 3 |
| screen-capture-windowing | screenpipe-screen | src/screenshot_privacy.rs | source | 7 | 0 | 7 |
| screen-monitor-platform | screenpipe-screen | src/screenshot_privacy/gpu/d3d11.rs | source | 3 | 0 | 3 |
| screen-capture-windowing | screenpipe-screen | src/screenshot_privacy/macos.rs | source | 22 | 1 | 23 |
| screen-capture-windowing | screenpipe-screen | src/screenshot_privacy/scene.rs | source | 8 | 0 | 8 |
| screen-capture-windowing | screenpipe-screen | src/screenshot_privacy/stream.rs | source | 11 | 0 | 11 |
| screen-capture-windowing | screenpipe-screen | src/screenshot_privacy/strict_windows.rs | source | 7 | 0 | 7 |
| screen-capture-windowing | screenpipe-screen | src/screenshot_privacy/windows.rs | source | 2 | 2 | 4 |
| screen-capture-windowing | screenpipe-screen | src/screenshot_rate.rs | source | 4 | 0 | 4 |
| screen-capture-windowing | screenpipe-screen | src/snapshot_writer.rs | source | 6 | 0 | 6 |
| screen-capture-ocr-contract | screenpipe-screen | src/tesseract.rs | source | 6 | 0 | 6 |
| screen-capture-ocr-contract | screenpipe-screen | src/text_regions.rs | source | 11 | 0 | 11 |
| screen-capture-windowing | screenpipe-screen | src/utils.rs | source | 5 | 0 | 5 |
| screen-monitor-platform | screenpipe-screen | src/wgc_capture.rs | source | 18 | 4 | 22 |
| screen-macos-ocr | screenpipe-screen | tests/apple_vision_test.rs | integration | 2 | 0 | 2 |
| screen-capture-windowing | screenpipe-screen | tests/capture_error_test.rs | integration | 4 | 0 | 4 |
| screen-capture-windowing | screenpipe-screen | tests/capture_retry_test.rs | integration | 16 | 0 | 16 |
| screen-custom-ocr | screenpipe-screen | tests/custom_ocr_test.rs | integration | 0 | 2 | 2 |
| screen-capture-windowing | screenpipe-screen | tests/empty_window_name_test.rs | integration | 9 | 0 | 9 |
| screen-capture-windowing | screenpipe-screen | tests/frame_window_mismatch_test.rs | integration | 3 | 0 | 3 |
| screen-capture-windowing | screenpipe-screen | tests/monitor_cache_test.rs | integration | 7 | 0 | 7 |
| screen-capture-windowing | screenpipe-screen | tests/url_timing_test.rs | integration | 7 | 0 | 7 |
| screen-windows-ocr | screenpipe-screen | tests/windows_vision_test.rs | integration | 3 | 1 | 4 |
| sqlite-coordinator-durable-quarantine | screenpipe-sqlite-coordinator | src/lib.rs | source | 14 | 0 | 14 |
| sqlite-coordinator-durable-quarantine | screenpipe-sqlite-coordinator | src/quarantine.rs | source | 12 | 0 | 12 |
| sqlite-coordinator-durable-quarantine | screenpipe-sqlite-coordinator | src/verification.rs | source | 1 | 0 | 1 |
