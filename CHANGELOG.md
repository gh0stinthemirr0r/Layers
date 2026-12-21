# Changelog

All notable changes to **LAYERS** are documented in this file.

## [2.0.0] — 2026-12-21

Complete architectural rewrite from Go/Wails v1 into **Rust + Tauri 2.0 + Svelte 5 + TypeScript + Three.js**.

### Added
- **Interactive 3D Spatial Visualization (Three.js + WebGL 2)**:
  - **Stack Mode**: 7 beveled translucent OSI slabs with bespoke procedural protocol `CanvasTexture` surfaces, GLSL holographic scan rings, vertical photonic conduits, and 220 GPU-instanced telemetry packets reacting to live probe bursts and failures.
  - **Exploded Mode**: Expanded vertical separation with orbiting sub-test satellite nodes and smooth camera fly-to inspection.
  - **Topology & Security Constellation Mode**: Real-time 3D local host core surrounded by orbiting network interfaces, pulsing hazard beacons for vulnerable open ports, and parabolic energy arcs to remote endpoints.
  - `ACESFilmicToneMapping`, `EffectComposer` + `UnrealBloomPass` + `OutputPass` post-processing, damped `OrbitControls`, interactive raycasting, and screen-projected hover callouts.
- **Async Rust Diagnostic Engine (`tokio` + Tauri 2.0)**:
  - Concurrent (`Semaphore`-bounded) or sequential layer orchestration with exponential-backoff retries, per-layer timeouts, `CancellationToken` abort, and live `layers://telemetry` streaming.
  - **L1 Physical**: `sysinfo` + batched Windows `Get-NetAdapter` and `netsh wlan` RSSI/SSID/channel telemetry with `CREATE_NO_WINDOW`.
  - **L2 Data Link**: MAC/IPv4/IPv6 validation plus parsed `arp -a` neighbor discovery.
  - **L3 Network**: ICMP ping RTT min/avg/max, consecutive jitter, packet loss %, async DNS timing, and default gateway detection.
  - **L4 Transport**: Concurrent TCP 3-way handshake timing + RFC 1035 wire-format UDP DNS query/response verification.
  - **L5 Session**: Lifecycle setup, `socket2` TCP keepalive check, clean teardown, and rapid reconnect reuse delta.
  - **L6 Presentation**: Live `tokio-rustls` + `x509-parser` TLS handshake & X.509 certificate grading (`A+`–`F`), plus JSON/Base64/Gzip round-trip throughput benchmark.
  - **L7 Application**: Concurrent `reqwest` HTTP/HTTPS timing, redirect tracking, and security headers audit (`HSTS`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`).
  - **Security Posture Scanner**: Concurrent 18-port local exposure scan, VPN detection, composite risk score/grade, and actionable remediation guidance.
- **Svelte 5 Runes Obsidian Glass HUD**:
  - Tabbed inspector drawer (`Layer`, `Security`, `History`, `Config`, `Export`) with RTT sparklines, signal strength meters, TLS certificate cards, and security header badges.
  - Persistent run history with run-to-run status and latency diffing.
  - Pure-Rust multi-format report exporter: **PDF 1.4**, styled **HTML**, **JSON**, **CSV**, and **Markdown**.
- **Windows Packaging**:
  - NSIS setup installer, WiX MSI installer, standalone zip archive, and SHA-256 checksums.
