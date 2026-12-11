<p align="center">
  <img src="assets/icons/icon.png" alt="FASTO logo" width="84" height="84" />
</p>

<h1 align="center">FASTO</h1>

<p align="center">
  <strong>FASTO is a unified desktop application combining high-performance download management, archive compression, extraction, and application integrations.</strong>
</p>

<p align="center">
  <img alt="Platform: Windows (verified) | Linux & macOS (configured)" src="https://img.shields.io/badge/platform-Windows%20(verified)%20%7C%20Linux%20%2F%20macOS%20(source)-blue" />
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-green" />
  <img alt="Electron 44 + React 19 + Rust" src="https://img.shields.io/badge/stack-Electron%2044%20%C2%B7%20React%2019%20%C2%B7%20Rust-0E0F11" />
</p>

---

## 2. Overview

FASTO unifies a multi-connection desktop download manager and a native streaming archive workspace inside a single Electron + Rust application. Instead of juggling separate download tools and external archive CLIs, FASTO runs its download engines and an in-process Rust archive core (`fasto-archive`) behind one task queue, one storage manager, one settings store, and one user interface.

When a download finishes, FASTO automatically detects whether the payload is an archive, protects incomplete `.fasto-dl` staging files from premature extraction, optionally verifies archive integrity (`verifyFirst`), and chains extraction tasks directly inside the same Task Manager.

---

## 3. Features

### Download Manager (Implemented)

- **Segmented HTTP/HTTPS Downloads**: Dynamic `Range` probing, multi-connection transfers, Windows sparse pre-allocation, retry/backoff on transient 5xx/network interruptions, and pause/resume/cancel.
- **Multi-Protocol Support**: BitTorrent (`magnet:` / `.torrent` via WebTorrent) and Usenet (`.nzb` / NNTP / yEnc) alongside HTTP/HTTPS.
- **Multi-Network Routing & Limits**: OS network adapter discovery, per-interface socket binding, HTTP/SOCKS proxy tunneling, speed limits, and calendar data quotas.
- **Download Queue & Scheduling**: Concurrent task limits, priority controls, time-window scheduling, custom download locations, and persistent crash-recovery manifests.
- **History & Progress Telemetry**: Real-time speed/ETA calculation, completion history, and automatic archive detection on completed downloads.

### Archive Manager (Implemented)

- **Supported Read / Inspect / Test / Extract Formats**: `ZIP` / `ZIP64` / Split-ZIP (`.z01`..), `7z` (LZMA, LZMA2, PPMd, BCJ/BCJ2, solid blocks, AES-256 encrypted headers), `TAR` (`.tar`, `.tar.gz`/`.tgz`, `.tar.bz2`/`.tbz2`, `.tar.xz`/`.txz`, `.tar.zst`/`.tzst`), and `RAR4` / `RAR5` (via optional `rar` feature).
- **Archive Creation**: Multi-source batch `ZIP` / `ZIP64` packing with configurable compression levels (`0` Store through `9` Best).
- **Archive Workspace Capabilities**: Entry tree browsing & search filtering, selective extraction, custom output destinations, password-protected archive prompts, CRC32/SFV/header integrity testing, resumable ZIP extraction with persistent checkpoints (Pause / Resume / Cancel / Restore across restarts), conflict policies (`fail`, `skip`, `rename`, `replace`), and disk-space floor guards (`keepFreeBytes`).

### Integrations & Status

- **Browser Companion Bridge** _(Implemented)_: Loopback HTTP endpoint on `127.0.0.1` receiving downloads/context from companion browser extensions and `fasto://` / `magnet:` deep links.
- **Download-to-Archive Chaining** _(Implemented)_: Automatic format detection on download completion (`detectedArchive`), optional pre-extraction integrity verification, and queued auto-extraction.
- **Multi-Source ZIP Creation** _(Implemented)_; **7z/TAR Creation** _(Planned — read/extract only today)_.
- **Linux AppImage / DEB / RPM Builds** _(Configured in `electron-builder.yml`; requires building on a Linux host/CI)_.

---

## 4. Screenshots

### Downloads (Dark Theme & Light Theme)

| Dark Theme                                                     | Light Theme                                                      |
| -------------------------------------------------------------- | ---------------------------------------------------------------- |
| ![FASTO Downloads Dark](assets/screenshots/downloads-dark.png) | ![FASTO Downloads Light](assets/screenshots/downloads-light.png) |

### Archive Manager & Task Manager

| Archive Manager (`Browse & Extract`)                      | Unified Task Manager                                       |
| --------------------------------------------------------- | ---------------------------------------------------------- |
| ![FASTO Archive Manager](assets/screenshots/archives.png) | ![FASTO Task Manager](assets/screenshots/task-manager.png) |

### History & Settings

| Unified History                                  | Settings                                           |
| ------------------------------------------------ | -------------------------------------------------- |
| ![FASTO History](assets/screenshots/history.png) | ![FASTO Settings](assets/screenshots/settings.png) |

---

## 5. Technology Stack

| Layer                          | Technologies Used                                                                                                                                                 |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Desktop Shell**              | Electron `44` (`electron-vite` + `electron-builder`)                                                                                                              |
| **Frontend UI**                | React `19`, TypeScript `5.9`, Tailwind CSS `v4`, Base UI (`@base-ui/react`), Zustand `5`, Lucide React                                                            |
| **Main Process & Persistence** | Node.js (bundled by Electron), JSON state/history ledgers under Electron `userData` (`src/main/jsonFile.ts`, `src/main/tasks/taskManager.ts`)                     |
| **Download & P2P Engines**     | Custom Node HTTP(S) Range/sparse downloader, `webtorrent` `3.0.21` (`parse-torrent`, `fs-chunk-store`, `node-datachannel`), custom NNTP/yEnc Usenet pipeline      |
| **Native Archive Core**        | Rust (`fasto-archive` crate compiled as `fasto_archive.dll` / `.so` / `.dylib`) loaded in-process via `koffi` `2.16`                                              |
| **Archive & Crypto Crates**    | `zip`, `sevenz-rust2`, `lzma-rust2`, `tar`, `flate2` (`zlib-rs`), `bzip2`, `zstd`, `brotli`, `ppmd-rust`, `unrar-ng-sys`, `aes`, `cbc`, `pbkdf2`, `sha2`, `rayon` |
| **Tooling & Quality**          | TypeScript `tsc`, ESLint `9`, Prettier `3`, Node built-in test runner (`node:test`), Chromium CDP integration harness                                             |

---

## 6. Installation

### Windows (Verified)

1. Download or copy from `release/windows/`:
   - **Standalone Portable Executable**: Run `fasto.exe` directly from any folder — no Node.js, Python, Rust, or administrator privileges required.
   - **Windows Installer**: Run `fasto-setup.exe` for Start Menu shortcuts, optional desktop shortcut, protocol handlers, and standard Add/Remove Programs uninstall (preserving user data).
2. On first launch, FASTO initializes its configuration, task ledger, and rotating log directory inside `%APPDATA%\FASTO` (or your configured downloads/archive folders inside **Settings**).

### Linux (Source / CI Build)

Prebuilt Linux packages require compilation on a Linux host (not cross-built on Windows because native `libfasto_archive.so` and Linux packaging targets run natively on Linux). See [Building from Source](#8-building-from-source) below.

---

## 7. Development Setup

### Prerequisites

- **Node.js 22+** and **npm**
- **Rust toolchain (`rustc` / `cargo`)**:
  - Windows: `x86_64-pc-windows-gnu` with MinGW-w64 UCRT (`gcc`) or MSVC build tools
  - Linux: GCC/Clang build essentials

### Setup & Commands

```bash
# Clone the repository and enter project directory
git clone <your-repo-url> fasto
cd fasto

# Install dependencies, apply patches, and brand local dev Electron binary
npm install

# Copy example environment overrides (optional)
cp .env.example .env

# Build native Rust archive core + TypeScript check + Electron Vite bundles
npm run build

# Start FASTO in development mode with hot reload
npm run dev
```

### Testing & Verification Commands

```bash
npm run typecheck       # Typecheck node (main/preload) and web (renderer)
npm run lint            # ESLint checks across TypeScript/React/scripts
npm run test:unit       # Native FFI unit tests + security boundary tests
npm run test:security   # URL, filename sanitization & secret-redaction checks
npm run test:e2e        # Live Electron + CDP download, archive & recovery suite
npm run audit           # Production NPM dependency audit
```

---

## 8. Building from Source

### Windows (`fasto.exe` & Installer)

```bash
# Produces:
# - dist/fasto.exe        (single-file standalone portable executable)
# - dist/fasto-setup.exe  (x64 NSIS installer with asInvoker manifest)
# - dist/win-unpacked/    (unpacked bundle)
npm run build:win

# Sign release executables (requires Windows SDK signtool.exe + OV/EV cert env vars)
npm run verify:sig
```

See [`docs/CODE_SIGNING.md`](docs/CODE_SIGNING.md) for Authenticode signing setup (`CSC_LINK`, hardware tokens, RFC 3161 timestamping, and SmartScreen trust guidance).

To omit the `unrar-ng-sys` C++ library and build strictly with open-source codecs (`ZIP`, `7z`, `TAR.*`), set `FASTO_ARCHIVE_NO_RAR=1` before running `npm run build:native` or `npm run build:win`.

### Linux (`AppImage`, `.deb`, `.rpm`, `.tar.gz`)

Run on a Linux `x64` or `arm64` environment with Rust, Node.js 22+, and standard packaging tools installed:

```bash
npm install
npm run build:linux
```

Outputs are configured in `electron-builder.yml` under `dist/`.

---

## 9. Project Structure

```text
fasto/
├── README.md
├── LICENSE                       # MIT License (FASTO Author & Contributors)
├── THIRD_PARTY_NOTICES.md        # Complete third-party dependency & codec notices
├── CHANGELOG.md
├── CONTRIBUTING.md
├── .gitignore
├── .env.example
├── package.json                  # App scripts & Electron/React dependencies
├── electron.vite.config.ts       # Main, preload, and renderer build config
├── electron-builder.yml          # Windows & Linux packaging configuration
├── assets/
│   ├── icons/                    # SVG, PNG, ICO, ICNS brand assets
│   └── screenshots/              # Verified UI screenshots (dark/light/screens)
├── build/                        # electron-builder icons, NSIS hook, entitlements
├── docs/
│   ├── ARCHITECTURE.md           # Runtime & FFI architecture notes
│   ├── CODE_SIGNING.md           # Windows Authenticode & SmartScreen trust guide
│   ├── SECURITY.md               # Verified security controls
│   └── sbom.cdx.json             # CycloneDX software bill of materials
├── licenses/                     # Full bundled third-party license texts
├── native/
│   └── archive-core/             # Rust cdylib/rlib crate ("fasto-archive")
├── patches/                      # patch-package fixes for WebTorrent & simple-peer
├── resources/                    # Window icons & staged fasto_archive native binary
├── scripts/                      # Native build, icon generator & branding helpers
├── src/
│   ├── main/                     # Electron main process (download, archive, network, tasks, storage, ipc)
│   ├── preload/                  # Typed contextBridge exposure (window.fasto)
│   ├── shared/                   # Shared types, IPC contract & boundary security helpers
│   └── renderer/                 # React 19 UI (AppHeader, Downloads, Archives, Tasks, History, Settings)
├── tests/
│   ├── archiveEngine.test.mts    # In-process Koffi + Rust archive engine test suite
│   ├── security.test.mts         # URL/filename/redaction security tests
│   └── electronIntegration.mjs   # End-to-end live Electron + CDP test harness
└── release/
    ├── windows/                  # Standalone Windows release package (fasto.exe, README.txt, THIRD_PARTY_NOTICES.txt)
    └── linux/                    # Linux build readiness notes (README.txt)
```

_(Note: FASTO uses Electron-Vite's `src/{main,preload,renderer,shared}` source layout for direct Vite/TypeScript compilation rather than a non-standard `src/` layout.)_

---

## 10. Security

- **Download Validation**: All URLs and HTTP redirect targets pass through `safeHttpUrl`; server-supplied filenames pass through `sanitizeFileName`.
- **Archive Extraction Safety**: `fasto-archive` validates entry names against path traversal/zip-slip, refuses extraction on incomplete `.fasto-dl` staging files, and enforces free disk-space checks.
- **Local Bridge & Secrets**: The browser extension HTTP listener binds only to `127.0.0.1`, proxy/Usenet passwords use Electron `safeStorage` when available, logs redact auth headers/tokens/userinfo via `redactSecrets`, and E2E test environment knobs are disabled in packaged builds (`app.isPackaged`).

See [`docs/SECURITY.md`](docs/SECURITY.md) and [`tests/security.test.mts`](tests/security.test.mts) for full details.

---

## 11. Roadmap

- **Completed**
  - Unified Electron + Rust in-process archive and download engine (`ZIP`, `7z`, `RAR`, `TAR.*`).
  - Automatic archive detection, verification, and post-download extraction chaining.
  - Unified Task Manager, Storage Manager, rotating logs, Dark/Light themes, and Windows portable/installer packaging.
- **In Progress / Verification Needed**
  - Linux (`AppImage`, `.deb`, `.rpm`) and macOS (`.dmg`) release builds generated and tested on native hosts/CI.
- **Planned**
  - Archive creation support for `.7z` and `.tar.*` formats alongside `ZIP`/`ZIP64`.
  - Automated GitHub Actions release matrix for Windows, Linux, and macOS binaries.

---

## 12. Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for local setup, coding style, test requirements, and license compatibility guidelines.

---

## 13. License and Third-Party Notices

- Project code is licensed under the **[MIT License](LICENSE)** (`Copyright (c) 2026 FASTO Author & Contributors`).
- Bundled third-party components, fonts, Electron/Chromium notices, `MPL-2.0` (`node-datachannel`), and Alexander Roshal's **UnRAR Freeware License** (`unrar-ng-sys`) are documented in **[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)** and stored in [`licenses/`](licenses/).

---

## 14. Support

To report bugs, request features, or report build problems, open an issue in your project repository with your OS version, FASTO version, and redacted logs from `<userData>/logs/fasto.log` (never share raw tokens or passwords).
