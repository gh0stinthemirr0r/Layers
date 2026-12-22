<p align="center">
  <img src="src-tauri/icons/icon.svg" width="76" alt="Layers logo: three stacked plates">
</p>

<h1 align="center">Layers</h1>

<p align="center"><strong>Checks all seven OSI layers of your Windows PC's network connection, plus its open ports, and shows what each check found.</strong></p>

<p align="center">
  <a href="https://github.com/gh0stinthemirr0r/Layers/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/gh0stinthemirr0r/Layers?label=release&color=1b7447"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-48545a"></a>
  <img alt="Windows 10 and 11, x64" src="https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-1f6fc4">
</p>

<p align="center">
  <a href="https://github.com/gh0stinthemirr0r/Layers/releases/latest"><strong>Download</strong></a> ·
  <a href="#a-tour-of-the-app">Tour</a> ·
  <a href="#what-each-layer-checks">Checks</a> ·
  <a href="#settings">Settings</a> ·
  <a href="#build-from-source">Build</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

[![Diagnostics page after a run: seven rack plates line up with a table that gives each layer's status, result, latency and number of checks passed](docs/screenshots/diagnostics.png)](docs/screenshots/diagnostics.png)

When a connection misbehaves, the useful question is *where*. Layers checks each level in turn, from the network adapter up to the web request, and points at the one with the problem. A full run usually takes a few seconds.

- **Real probes, no simulation.** Adapter state, ARP, ping, DNS, TCP, UDP, TLS certificates, and HTTP security headers.
- **A security check of the PC itself.** 18 common service ports, VPN status, a grade, and advice for each finding.
- **A record of past runs.** Reopen any saved run, or compare two layer by layer.
- **Reports in five formats.** PDF, HTML, CSV, JSON, and Markdown.
- **Small and local.** A Rust and Tauri desktop app with no account, no telemetry, and no server of its own.

*The screenshots are the real desktop app showing live results. The computer name, Wi-Fi name, private IP addresses, and MAC addresses were replaced with example values before each picture was taken.*

## Contents

- [Install](#install)
- [A tour of the app](#a-tour-of-the-app)
- [What each layer checks](#what-each-layer-checks)
- [The security scan](#the-security-scan)
- [How results are scored](#how-results-are-scored)
- [Settings](#settings)
- [Reports](#reports)
- [Your data and network traffic](#your-data-and-network-traffic)
- [Build from source](#build-from-source)
- [How it is built](#how-it-is-built)
- [Troubleshooting](#troubleshooting)
- [License](#license)

## Install

Layers runs on Windows 10 and 11, 64-bit. Open the [latest release](https://github.com/gh0stinthemirr0r/Layers/releases/latest), expand **Assets**, and choose one download:

| Download | Choose it when |
| --- | --- |
| `Layers_2.1.0_x64-setup.exe` | You want the normal installer. Best for most people. |
| `Layers_2.1.0_x64_en-US.msi` | You deploy software with MSI packages. |
| `Layers-2.1.0-windows-x64-standalone.zip` | You want a portable copy. Extract it and run `layers.exe`. |

**The downloads are not code-signed**, so Windows SmartScreen may warn about an unknown publisher the first time. To check that a file is the one published here, compare its hash with the matching line in `SHA256SUMS.txt`:

```powershell
Get-FileHash -Algorithm SHA256 .\Layers_2.1.0_x64-setup.exe
```

The app needs the Microsoft Edge WebView2 Runtime, which Windows 11 and most Windows 10 PCs already have.

## A tour of the app

### Diagnostics

Select the layers you want and choose **Run diagnostics**. Results appear as each layer finishes, and you can cancel at any time. The rack on the left is a diagram of the table beside it: each plate is a layer, each block is one check, and the colored edge is the status. Point at a row to find its plate, or drag the rack to turn it.

Green means passed, amber means warning, and red means failed. Those colors are not used for anything else, and every status also has an icon and a word.

### One layer in detail

Open a row or a plate to pull that layer out and see its checks one by one. Each check expands to show its evidence.

| TLS certificates (layer 6) | Ping and DNS (layer 3) |
| :---: | :---: |
| [![Layer 6 in detail, with the TLS version, cipher and certificate dates of each host](docs/screenshots/layer-6.png)](docs/screenshots/layer-6.png) | [![Layer 3 in detail, with a plot of each ping's round-trip time](docs/screenshots/layer-3.png)](docs/screenshots/layer-3.png) |

**Run this layer only** repeats just that layer. The up and down arrows move to the next layer, and <kbd>Esc</kbd> goes back to the table.

### Network

A map of this PC: its adapters on the left, listening ports in front, and the hosts contacted in the last run on the right. The tables below list each adapter's addresses and traffic, and the neighbors in the ARP table.

[![Network page in the dark theme: a map of this PC with its adapter, listening ports and contacted hosts, above the adapter table](docs/screenshots/network-dark.png)](docs/screenshots/network-dark.png)

### Security

Findings in order of severity, with what to do about each one, then every listening port that was found.

[![Security page: grade, risk score, findings with advice, and the listening ports](docs/screenshots/security.png)](docs/screenshots/security.png)

### History

Your saved runs, up to the latest 100, with a chart of their health scores. Open one to see it again in full, or select two to compare status and latency layer by layer.

[![History page: a health score chart, and two runs compared layer by layer](docs/screenshots/history.png)](docs/screenshots/history.png)

### Light and dark

The app follows the Windows theme unless you choose one in **Settings** or with the button in the sidebar.

[![Diagnostics page in the dark theme](docs/screenshots/diagnostics-dark.png)](docs/screenshots/diagnostics-dark.png)

The **Activity log** at the bottom of the window lists every event of a run as it happens. Every control works from the keyboard.

## What each layer checks

| Layer | What it does | Warning or failure when |
| --- | --- | --- |
| **7 Application** | Requests each web address with HTTP GET. Records the status code, HTTP version, response time, final address after redirects, and five security headers: HSTS, CSP, X-Frame-Options, X-Content-Type-Options, and Referrer-Policy. | **Warning:** redirect status, or at most one of the five headers present. **Failed:** status 400 or above, or no response. |
| **6 Presentation** | Makes a TLS handshake with each host and reads the certificate: TLS version, cipher suite, issuer, and days until it expires. Then checks JSON, Base64, and gzip by encoding and decoding test data. | **Warning:** certificate expires within 21 days, or TLS older than 1.2. **Failed:** expired or untrusted certificate, or no handshake. |
| **5 Session** | Opens a TCP session with each host, turns on keepalive, closes it, and times a second connection. | **Failed:** a session cannot be opened. |
| **4 Transport** | Times the TCP handshake with each host, and sends one DNS query over UDP to check that a valid reply returns. | **Warning:** handshake slower than the latency warning limit. **Failed:** connection refused or timed out, or no valid UDP reply. |
| **3 Network** | Pings each host for round-trip time, jitter, and packet loss. Looks up one name in DNS and finds the default gateway. | **Warning or failed:** latency or packet loss over the limits in Settings, or the name does not resolve. |
| **2 Data Link** | Checks that each active adapter has an IP address and a MAC address, and reads the ARP table for neighbors. | **Warning:** no MAC address, or a VPN without an IP address. **Failed:** any other adapter without an IP address. |
| **1 Physical** | Reads each adapter's link state, speed, traffic, and frame errors, and the Wi-Fi signal, network name, and channel. | **Warning:** more than 100 frame errors, weak Wi-Fi, or a disconnected VPN, virtual, or Bluetooth adapter. **Failed:** very weak Wi-Fi. |

Disconnected Ethernet and Wi-Fi adapters are marked **Skipped**. A layer where some checks passed and others failed is shown as **Partly failed**.

## The security scan

The scan looks at this PC only. It never probes other devices on your network.

It tries to open these TCP ports on `127.0.0.1`: 21 FTP, 22 SSH, 23 Telnet, 25 SMTP, 53 DNS, 80 HTTP, 110 POP3, 135 MS-RPC, 139 NetBIOS, 143 IMAP, 443 HTTPS, 445 SMB, 1433 MSSQL, 3306 MySQL, 3389 RDP, 5432 PostgreSQL, 6379 Redis, and 8080 HTTP-ALT.

**A port on this list is listening on your PC. It is not necessarily reachable from the network**, because Windows Firewall may block it. A normal Windows PC has 135 and 445 open.

The risk score starts at 0 and goes up to 100, where lower is better:

| Found | Adds |
| --- | ---: |
| No active VPN | 12 |
| Open port rated critical (Telnet, RDP, Redis) | 26 each |
| Open port rated high (FTP, POP3, MS-RPC, NetBIOS, SMB, MSSQL, MySQL) | 16 each |
| Open port rated medium (SMTP, IMAP, PostgreSQL) | 9 each |

SSH, DNS, HTTP, HTTPS, and HTTP-ALT are listed but add nothing. The grade is **A+** up to 15, **A** up to 30, **B** up to 48, **C** up to 68, **D** up to 84, and **F** above that.

## How results are scored

The **health score** is 80% layer results and 20% security. Each layer counts as 100 when it passed, 80 when skipped, 78 with a warning, 55 when partly failed, and 15 when failed. Security counts as 100 minus the risk score.

A failed layer is tried again, up to two more times by default, with a longer wait before each attempt. The result shown is from the last attempt.

## Settings

[![Settings page: theme, how checks run, and the limits for warnings and failures](docs/screenshots/settings.png)](docs/screenshots/settings.png)

| Setting | Default |
| --- | --- |
| Theme | Match system |
| Check several layers at once | On, 4 at a time |
| Stop at the first failed layer | Off. Applies when layers run one by one. |
| Try failed layers again | On, 2 extra attempts, first wait 350 ms, each wait 1.6× longer |
| Latency warning, failure | 100 ms, 350 ms |
| Packet loss warning, failure | 2%, 10% |
| Wi-Fi signal warning, failure | Below 45%, below 25% |
| Save every finished run | On, keeps the latest 40 |

You can also change what each layer contacts, how long it may take, and which of its checks run:

| Layer | Contacts by default | Time limit |
| --- | --- | ---: |
| 7 Application | `https://www.cloudflare.com`, `https://www.google.com`, `https://api.github.com` | 15 s |
| 6 Presentation | `cloudflare.com:443`, `github.com:443` | 12 s |
| 5 Session | `1.1.1.1:443`, `github.com:443` | 10 s |
| 4 Transport | TCP `1.1.1.1:443` and `8.8.8.8:53`, UDP DNS `8.8.8.8:53` | 10 s |
| 3 Network | Ping `1.1.1.1` and `8.8.8.8`, DNS name `cloudflare.com` | 12 s |
| 2 Data Link | Nothing | 6 s |
| 1 Physical | Nothing | 8 s |

Put your own servers here to check the services you depend on.

## Reports

**Export report** saves the run on screen to `%APPDATA%\LayersStudio\reports` and offers to show the file.

| Format | Good for |
| --- | --- |
| PDF | Sending or printing |
| HTML | Reading in a browser. One file, no external resources. |
| Markdown | Pasting into a ticket or wiki |
| CSV | A spreadsheet |
| JSON | Scripts. Holds everything the run recorded. |

[![First page of an exported PDF report](docs/screenshots/report-pdf.png)](docs/screenshots/report-pdf.png)

**Reports contain your private IP addresses, MAC addresses, and Wi-Fi name.** Check a report before you share it.

## Your data and network traffic

Everything is stored on your PC, in `%APPDATA%\LayersStudio`:

| Path | Holds |
| --- | --- |
| `config.json` | Settings |
| `history\` | One JSON file for each saved run |
| `reports\` | Exported reports |

A run contacts only the hosts listed in **Settings**, plus one DNS query for `example.com` as the UDP test. Layers sends no usage data and does not check for updates. Uninstalling may leave this folder behind; delete it yourself to remove your history.

## Build from source

You need, on 64-bit Windows:

- [Node.js](https://nodejs.org) 20 or later, and [pnpm](https://pnpm.io)
- [Rust](https://rustup.rs), stable, with the MSVC toolchain
- Visual Studio 2022 Build Tools with **Desktop development with C++** and a Windows SDK
- Microsoft Edge WebView2 Runtime

```powershell
git clone https://github.com/gh0stinthemirr0r/Layers.git
cd Layers
pnpm install
```

| Command | Does |
| --- | --- |
| `pnpm tauri dev` | Runs the desktop app and reloads it as you edit |
| `pnpm dev` | Runs only the interface, in a browser at `http://localhost:1424`, with sample data |
| `pnpm check` | Type-checks the interface |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Runs the Rust tests |
| `pnpm tauri build --bundles "nsis,msi"` | Builds `layers.exe` and both installers |

Keep the quotes around `"nsis,msi"`; PowerShell splits the list without them. The first release build compiles every dependency and can take 20 minutes or more.

The results are in `src-tauri\target\release\`: `layers.exe`, `bundle\nsis\`, and `bundle\msi\`.

## How it is built

The Rust side runs the probes and streams progress to the interface as `layers://telemetry` events. The interface is Svelte 5 with TypeScript, and Three.js draws the rack and the network map.

```text
src/                              Interface
├── App.svelte                    Sidebar, header, current page, activity log
├── app.css                       Color, type and spacing for both themes
└── lib/
    ├── api/bridge.ts             Calls to the Rust side, and sample data for the browser
    ├── stores/                   Current run, saved runs, settings, theme
    ├── format.ts                 Units, status wording, evidence shown for each check
    ├── three/                    Layer rack and network map
    ├── components/               Results table, layer detail, plots, header, sidebar
    └── pages/                    Diagnostics, Network, Security, History, Settings
src-tauri/src/                    Desktop app
├── engine.rs                     Runs layers, retries, cancels, scores, sends events
├── layers/layer1.rs … layer7.rs  The probes
├── security.rs                   Port scan, findings, risk score
├── history.rs                    Saved runs and comparison
├── reports.rs                    PDF, HTML, CSV, JSON and Markdown
├── config.rs                     Settings file and its checks
└── commands.rs                   Commands the interface can call
```

The PDF writer has no dependencies; it writes PDF 1.4 directly. Windows tools that some probes call (`ping`, `arp`, `netsh`, `route`, and PowerShell's `Get-NetAdapter`) run without opening a console window.

## Troubleshooting

**Every ping fails but web pages load.** Your network probably blocks ICMP. Layer 3 will fail while layers 4 to 7 pass. Change the ping hosts in Settings to ones that answer on your network.

**Layer 6 fails at work but the site opens in a browser.** A company proxy that inspects TLS uses its own certificate. Layers trusts only the built-in Mozilla root certificates, not the Windows store, so it reports that certificate as untrusted.

**Layer 7 shows a warning for a healthy site.** The site sends at most one of the five security headers. That describes the site, not your connection.

**Layer 1 shows a warning for an adapter you do not use.** Disconnected Bluetooth, virtual, and VPN adapters count as warnings. Disable the adapter in Windows to clear it.

## License

[MIT](LICENSE) © Aaron Stovall
