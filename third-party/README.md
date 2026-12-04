# Screenpipe's reqwest patches

The two reqwest directories are crates.io snapshots of 0.12.28 and 0.13.4.
Their `.cargo_vcs_info.json` files identify the upstream revisions. Both Cargo
lockfiles use these snapshots: the desktop app and CLI use 0.13 directly, and
Tauri HTTP, Hugging Face Hub, and Sentry also pull in 0.12.

Screenpipe's changes are in each snapshot's `Cargo.toml`, `src/proxy.rs`, and
`src/connect.rs`. Both use `windows_system_proxy.rs` to resolve Windows PAC
and WPAD settings through the same `proxyres` dependency as Enterprise.
The original Cargo manifests describe the upstream snapshots. Update both versions and
lockfiles together when updating the dependency.

`proxyres-1.5.7` is a crates.io snapshot shared by both reqwest versions
and Enterprise. The patch checks for a static/direct route before opening
WinHTTP and only caches successful WinHTTP initialization.
