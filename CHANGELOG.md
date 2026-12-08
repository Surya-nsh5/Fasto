# Changelog

All notable changes to **FASTO** are documented in this file.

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
