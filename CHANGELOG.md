# Changelog

All notable changes to **FASTO** are documented in this file.

## [1.2.3] - 2026-12-15

### Fixed

- **Test Determinism & Release Packaging**:
  - Made archive pause/resume and restore unit tests deterministic against fast NVMe SSD runners (`tests/archiveEngine.test.mts`).
  - Published unified Windows (`fasto.exe`, `fasto-setup.exe`) and Linux (`AppImage`, `.deb`, `.rpm`, `.tar.gz`) release builds.

## [1.2.2] - 2026-12-15

### Fixed

- **Cross-Platform CI Release Automation**:
  - Passed `--publish never` in `build:win` and `build:linux` so tagged GitHub Actions builds never attempt implicit `GH_TOKEN` publishing before `publish-release` collects both Windows and Linux packages.
  - Added explicit `CARGO_BUILD_TARGET` (`x86_64-pc-windows-gnu`) resolution in `scripts/build-native.mjs` and separated CI build/packaging steps (`AppImage`, `deb`, `rpm`, `tar.gz`) cleanly.

## [1.2.1] - 2026-12-15

### Fixed

- **Linux & Windows Release Pipeline**:
  - Added required `homepage`, `repository`, and `maintainer` email metadata in `package.json` and `electron-builder.yml` so Linux `.deb` and `.rpm` FPM builds pass validation.
  - Added `.gitattributes` LF normalization for cross-platform `prettier --check` compatibility on Windows runners, guarded MinGW linker flags in `scripts/build-native.mjs`, and unified Windows + Linux asset publishing under a single `publish-release` workflow job.

## [1.2.0] - 2026-12-15

### Fixed & Improved

- **Multi-Network (Wi-Fi + LAN) Single-Connection Fallback & Notice**:
  - Expanded HTTP probing ([`probeUrl`](src/main/download/probe.ts)) to fall back to a plain non-Range `GET` when a server responds `400`, `403`, `405`, `416` (non-empty), `501`, or drops a `Range` probe—allowing single-stream downloads cleanly instead of failing.
  - Added automatic single-network failover on non-splittable downloads and automatic single-connection downgrade (`supportsRanges = false`, 1 whole-file stream) when all connected adapters fail parallel Range requests at byte 0 (`400`/`401`/`403`/`405`/`416`/`429`/`501`/`503`).
  - Added clear non-blocking **Notice** banners in `NewDownloadDialog` (with quick 1-click adapter switch pills when Wi-Fi & LAN are both connected) and `DownloadingScreen` (`networkNotice`), keeping the download working normally.

### Release & Linux Support

- **Multi-Platform Release Workflow**: Updated `.github/workflows/release.yml` and `electron-builder.yml` (`x64` AppImage, `.deb`, `.rpm`, `.tar.gz` with Linux desktop metadata and icon) to build and publish **both Windows and Linux** release artifacts on version tags (`v*`).

## [1.1.0] - 2026-12-11

### Performance

- **Adaptive Network Polling & Zero-Allocation Diffing**: Switched `NetworkMonitor` from unconditional 1 Hz polling + `JSON.stringify` comparison to field-by-field diffing (`2.5 s` active / `15 s` idle) with clean shutdown disposal.
- **Parallel Cached Storage Metrics**: Parallelized storage folder sizing (`Promise.all`), added `4 s` TTL caching with in-flight request deduplication (`getStorageOverview()`), and cache invalidation on task completion.
- **UI & Hook Optimizations**: Added visibility-aware guards on background renderer hooks, batched startup download hydration (`receiveDownloadsSnapshot()`), single-pass `useMemo` counts/filtering in Task Manager, and excluded non-runtime folders from ASAR packaging (`fasto-setup.exe` reduced from `257.7 MB` to `131.5 MB`).

### Archive Extraction & Reliability

- **Resumable ZIP Extraction Checkpoints**: Added persistent per-job extraction checkpoints (`<userData>/tasks/checkpoints/<jobId>.json`), source/destination/file-size validation on resume, continuous cumulative progress reporting across restarts in `fasto-archive`, and live **Start / Pause / Resume / Cancel / Restore** controls in Archives & Task Manager.
- **Cancellation & In-Place Restore Safety**: Automatically restores paused in-place ZIP journals on cancellation so no orphaned journal or truncated archive remains.

### Windows Distribution & Security

- **Authenticode Code Signing Prep & Trust Docs**: Added SHA-256 + RFC 3161 signing scripts (`scripts/sign-windows.mjs`, `scripts/verify-signature.mjs`), `asInvoker` manifest defaults, user-data preservation (`deleteAppDataOnUninstall: false`), `fasto-setup.exe` x64 NSIS packaging, and `docs/CODE_SIGNING.md`.
- **IPC Hardening & Expanded Automated Tests**: Tightened IPC path/priority validation and added pause/resume, in-place restore, corrupted-ZIP rejection, and live Electron restart checkpoint E2E tests.

## [1.0.0] - 2026-12-08

### Added

- **Unified FASTO Desktop Application**: Single Electron 44 + React 19 + TypeScript application (`com.fasto.app`) with custom monochrome "F" brand icon (`build/`, `resources/`, `assets/icons/`).
- **Multi-Protocol Download Engine**:
  - Segmented HTTP/HTTPS downloads with Range probing, Windows sparse pre-allocation, retry/backoff, and pause/resume/cancel.
  - Multi-interface adapter discovery, routing preferences, per-adapter bandwidth/data caps, and proxy tunneling.
  - BitTorrent (`magnet:` and `.torrent`) support via WebTorrent and Usenet (`.nzb`) pipeline with NNTP/yEnc decoding.
  - Loopback companion browser bridge listening on `127.0.0.1` plus `fasto://` protocol handling.
- **In-Process Native Rust Archive Core (`fasto-archive`)**:
  - Loaded directly inside Electron via `koffi` FFI using a 32-byte atomic shared progress/cancellation buffer (`no` external archive CLI spawning).
  - Read, inspect tree, verify integrity, pause/resume journal restore, selective extraction, and conflict resolution (`fail`, `skip`, `rename`, `replace`) across `ZIP`/`ZIP64`/split-ZIP, `7z` (LZMA/LZMA2/PPMd/BCJ/BCJ2/AES-256), `TAR` (`.tar.gz`, `.tar.bz2`, `.tar.xz`, `.tar.zst`), and `RAR4`/`RAR5`.
  - Multi-source batch ZIP/ZIP64 creation with compression levels `0`–`9`.
- **Intelligent Download + Archive Workflow**:
  - Automatic archive format detection on completed downloads (`detectedArchive` metadata), incomplete `.fasto-dl` extraction guard, and optional automatic verification + extraction chaining.
- **Unified Task & Storage Management**:
  - Shared lifecycle (`queued`, `preparing`, `running`, `paused`, `completed`, `failed`, `cancelled`), priority scheduling, persistent task history, crash recovery, disk-space checks, and orphan temp cleanup.
- **Security, Documentation & Packaging**:
  - Input boundary helpers (`sanitizeFileName`, `safeHttpUrl`, `redactSecrets`), CycloneDX SBOM (`docs/sbom.cdx.json`), complete `THIRD_PARTY_NOTICES.md`, Windows standalone portable `fasto.exe`, and NSIS installer (`fasto-1.0.0-setup.exe`).
