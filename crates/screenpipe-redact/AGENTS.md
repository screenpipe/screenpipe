# AGENTS.md — crates/screenpipe-redact

Desktop Rust runtime for Screenpipe's on-device text (`v61_multilingual_sensitive_int8`) and vision (`rfdetr_v122a` + optional `pii_role_fusion_v4`) PII redaction.

## Single Sources of Truth

- **Upstream model lineage, SHA-256 hashes & eval receipts:** `screenpipe/screenpipe-pii-bench` (`models/release-manifest.json`)
- **GCS model lake:** `gs://screenpipe-pii-lake/` (`models/text/`, `models/vision/`)
- **Pinned static weights & Tinfoil enclave:** `screenpipe/privacy-filter`
- **Public benchmark:** `screenpipe/screenleak`

## Critical Invariants

1. **Zero OCR in shipped image redaction.** `rfdetr_v122a` runs pure vision (whole-frame + 4-tile NMS) plus optional zero-text OS accessibility role fusion (`pii_role_fusion_v4`). Never couple shipped image redaction to runtime OCR.
2. **CoreML EP configuration on macOS (`src/rfdetr.rs`).** Keep `CoreMLExecutionProvider` configured with `MLProgram + CPUAndGPU + static input shapes + subgraph support + model cache dir` (`183.3 ms` 5-pass 1080p, `125.2 ms` with a11y fusion — `11x` faster and `9.7x` less CPU than CPU EP). Preserve the `SCREENPIPE_RFDETR_DISABLE_COREML=1` opt-out for memory-constrained macOS deployments (`~986 MB` CPU vs `~1.6 GB` CoreML RSS).
3. **Immutable SHA-256 weight pins.** Whenever bumping `rfdetr_v*`, `pii_role_fusion_v*`, or text `v*` checkpoints here, keep commit SHAs and SHA-256 digests in lockstep with `screenpipe/privacy-filter/Dockerfile.cpu` and `screenpipe/screenpipe-pii-bench/models/release-manifest.json`.
4. **Rust toolchain & profiling.** Build and test with Rust `>= 1.94.0` (`cargo +1.94.0`). Before changing ONNX/CoreML session options or bumping vision weights, benchmark both `onnx-cpu` and `onnx-coreml` (cold + cached) with `rfdetr_ep_probe` under `/usr/bin/time -l`.

## Verification

```bash
cargo +1.94.0 test -p screenpipe-redact --features onnx-cpu
cargo +1.94.0 run --release -p screenpipe-redact --features onnx-coreml --example rfdetr_ep_probe -- --mode both --runs 5
```
