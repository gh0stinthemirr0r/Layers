<p align="center">
  <img src="src-tauri/icons/icon.svg" width="76" alt="LAYERS logo">
</p>

<h1 align="center">LAYERS</h1>

<p align="center"><strong>Interactive 3D OSI 7-layer network diagnostics &amp; security telemetry studio for Windows.</strong></p>

<p align="center">
  <a href="https://github.com/gh0stinthemirr0r/Layers/releases/latest"><strong>Download for Windows x64</strong></a> ·
  <a href="#osi-layer-coverage">Layer Coverage</a> ·
  <a href="#interactive-3d-spatial-views">3D Views</a> ·
  <a href="#build-from-source">Build from Source</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

**LAYERS v2** is a complete architectural rewrite of the original Go/Wails suite in **Rust, Tauri 2.0, Svelte 5, TypeScript, and Three.js**. It runs real asynchronous probes across all seven layers of the OSI model—plus a concurrent local port exposure and security posture scan—streaming live telemetry straight into a glowing WebGL 2 scene.

[![LAYERS v2 Stack view showing the 7 crystalline OSI slabs, glowing vertical photonic conduits, live scanning animation, and obsidian glass HUD](docs/screenshots/stack-overview.png)](docs/screenshots/stack-overview.png)

*Screenshots captured from the running app in its built-in browser preview dataset to keep local hostnames, IP addresses, and MAC addresses private. The desktop executable (`layers.exe`) always executes live system and network probes via Rust.*

---

## Interactive 3D Spatial Views

| Exploded Layer Inspection &amp; RTT Sparklines | 3D Topology &amp; Security Constellation |
| :---: | :---: |
| [![Exploded 3D OSI stack focused on Layer 3 Network showing ICMP ping RTT sparklines, jitter, packet loss, and orbiting sub-test satellites](docs/screenshots/exploded-inspector.png)](docs/screenshots/exploded-inspector.png) | [![3D Topology and Security Constellation showing local host core, orbiting network interfaces, crimson vulnerable port beacons, remote endpoint arcs, and Security Posture panel](docs/screenshots/topology-security.png)](docs/screenshots/topology-security.png) |

Click any screenshot to view it full-size.

- **Stack Mode** — Canonical 7-layer crystalline slab stack (`L7 Application` down to `L1 Physical`) with custom procedural protocol textures, GLSL holographic scan rings, and 220 GPU-instanced telemetry packets reacting to live probe bursts and failure jitter.
- **Exploded Mode** — Expands vertical spacing across the stack and smoothly flies the camera to any selected layer while orbiting sub-test satellite nodes display live status around each slab.
- **Topology Mode** — Transforms the viewport into a real-time host constellation: central local host core with gyroscope rings, inner ring of active network interfaces (Ethernet / Wi-Fi / VPN), middle ring of open local ports (pulsing crimson beacons for high/critical exposures), and outer ring of remote endpoints connected by parabolic energy arcs.

---

## Install on Windows

1. Open the [latest release](https://github.com/gh0stinthemirr0r/Layers/releases/latest) and expand **Assets**.
2. Choose **one** of the Windows x64 downloads below:

| Download | When to choose it |
| --- | --- |
| `Layers_2.0.0_x64-setup.exe` | Standard NSIS interactive setup. Recommended for most users. |
| `Layers_2.0.0_x64_en-US.msi` | Windows Installer package for MSI/enterprise deployments. |
| `Layers-2.0.0-windows-x64-standalone.zip` | Portable archive — extract to any writable folder and run `layers.exe`. |
| `SHA256SUMS.txt` | Verify file integrity against the published SHA-256 checksums. |

The desktop app uses the **Microsoft Edge WebView2 Runtime** (preinstalled on modern Windows 10/11). Binaries are unsigned, so Windows SmartScreen may display an unknown-publisher prompt on first launch.

<details>
<summary>Verify a download in PowerShell</summary>

Open PowerShell in your download folder and compare the hash with the matching line in `SHA256SUMS.txt`:

```powershell
Get-FileHash -Algorithm SHA256 .\Layers_2.0.0_x64-setup.exe
```

</details>

---

## OSI Layer Coverage

Every layer executes real probes inside an async `tokio` orchestration engine (`Semaphore`-bounded concurrency, exponential-backoff retries, per-layer timeouts, graceful cancellation, and live `layers://telemetry` event streaming).

| Layer | Name | Real Probes &amp; Telemetry |
| :---: | --- | --- |
| **L1** | **Physical** | `sysinfo` + batched Windows `Get-NetAdapter` &amp; `netsh wlan` — link carrier, speed, TX/RX bytes/errors, VPN classification, Wi-Fi RSSI/SSID/channel. |
| **L2** | **Data Link** | MAC address presence, MTU checks, IPv4/IPv6 bindings (`if-addrs`), and parsed `arp -a` neighbor discovery. |
| **L3** | **Network** | ICMP `ping` RTT min/avg/max, consecutive-sample jitter, packet loss %, timed async DNS lookup, and default gateway detection. |
| **L4** | **Transport** | Concurrent TCP 3-way handshake latency + RFC 1035 wire-format UDP DNS query/response verification. |
| **L5** | **Session** | TCP session setup, `socket2` keepalive configuration check, clean teardown, and rapid reconnect delta timing. |
| **L6** | **Presentation** | Live `tokio-rustls` + `x509-parser` TLS handshake &amp; certificate grading (`A+`–`F`, protocol, cipher suite, expiry days) + JSON/Base64/Gzip round-trip throughput benchmark. |
| **L7** | **Application** | Concurrent `reqwest` HTTP/HTTPS timing, redirect handling, and security headers audit (`HSTS`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`). |
| **SEC** | **Security Posture** | Concurrent 18-port local exposure scan (`127.0.0.1`), VPN tunnel detection, composite risk score (`0–100`) &amp; grade, and actionable remediation guidance. |

All Windows subprocess probes run with `CREATE_NO_WINDOW` so zero console windows flash during execution.

---

## HUD, Reporting &amp; Run History

- **Top Telemetry Bar** — Live composite health gauge, `Stack` / `Exploded` / `Topology` view switcher, `Orbit`, `Bloom`, `Reset` camera, and `HUD` collapse toggles, plus `Run` / `Cancel`.
- **OSI Stack Rail** — Canonical `L7 → L1` layer selector synced with 3D hover/focus state, per-layer enable toggles, live status pills, and latency readouts.
- **Right Inspector Drawer**:
  - **Layer** — Summary KPIs, sub-test cards, RTT sparklines, Wi-Fi signal meters, TLS grade shields, and HTTP security header badges.
  - **Security** — Risk grade, prioritized findings with fix advice, open local port grid, and interface inventory.
  - **History** — Persistent run storage with side-by-side **run-to-run status &amp; latency diffing**.
  - **Config** — Live editor for concurrency, global timeouts, retry policy, alert thresholds, and per-layer targets saved to `%APPDATA%\LayersStudio\config.json`.
  - **Export** — Pure-Rust multi-format report generation with one-click Reveal in Explorer: **PDF 1.4**, styled **HTML**, **JSON**, **CSV**, and **Markdown**.
- **Bottom Telemetry Ticker** — Live latency oscilloscope waveform and expandable streaming event console.

---

## Architecture

```text
src/
├── App.svelte                     # Full-viewport WebGL stage + floating glass HUD
└── lib/
    ├── api/bridge.ts              # Tauri 2 invoke/listen IPC + non-Tauri preview fallback
    ├── stores/telemetry.svelte.ts # Svelte 5 runes reactive telemetry state
    ├── three/                     # Three.js engine (OSI stack, GLSL shaders, packets, topology, bloom)
    └── components/                # TopBar, LayerRail, InspectorDrawer, Detail/Security/History/Config/Export
src-tauri/
└── src/
    ├── engine.rs                  # Async tokio orchestrator, retries, cancellation, live events
    ├── layers/layer1..layer7.rs   # Real OSI layer diagnostic probes
    ├── security.rs                # 18-port scanner & risk scoring engine
    ├── history.rs                 # Run persistence, retention cleanup & diffing
    ├── reports.rs                 # Pure-Rust PDF 1.4, HTML, JSON, CSV & Markdown exporter
    ├── config.rs                  # Validated JSON configuration store
    └── commands.rs                # Tauri 2 IPC command handlers
```

---

## Build from Source

### Prerequisites (Windows x64)
- **Node.js 20+** and **pnpm**
- **Rust (stable MSVC toolchain)**
- **Visual Studio 2022 Build Tools** (*Desktop development with C++* + Windows SDK)
- **Microsoft Edge WebView2 Runtime**

### Commands

```powershell
git clone https://github.com/gh0stinthemirr0r/Layers.git
Set-Location Layers
pnpm install

# Type-check & build frontend
pnpm check
pnpm build

# Run Rust unit test suite
cargo test --manifest-path src-tauri/Cargo.toml

# Launch live desktop app in dev mode
pnpm tauri dev

# Compile optimized release executable & Windows installers
pnpm tauri build --bundles nsis,msi
```

Compiled installers are written to `src-tauri/target/release/bundle/nsis/` and `src-tauri/target/release/bundle/msi/`, and the standalone binary is at `src-tauri/target/release/layers.exe`.

> **Note:** Runtime data (`config.json`, `history/`, and exported `reports/`) is stored under `%APPDATA%\LayersStudio` on Windows.

---

## License

Released under the [MIT License](LICENSE) — © Aaron Stovall.
