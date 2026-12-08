# FASTO Architecture

FASTO runs as a single Electron desktop application (`src/main/index.ts`) hosting a React 19 + Tailwind CSS v4 renderer (`src/renderer/`) over a typed `contextBridge` API (`src/preload/index.ts`) and an in-process Rust native archive core (`native/archive-core/`).

## Runtime Layers

1. **Main Process (`src/main/`)**
   - **Download Engine (`src/main/download/`)**: Segmented HTTP/HTTPS Range downloads (`httpTransfer.ts`, `chunkDownloader.ts`), Windows sparse allocation (`sparseFile.ts`), WebTorrent (`torrent/`), and Usenet/NNTP (`nzb/`).
   - **Network Coordination (`src/main/network/`)**: OS interface enumeration, socket/device binding (`deviceBinding.ts`), multi-adapter routing (`routes.ts`), proxy tunneling (`proxyTunnel.ts`), and bandwidth/quota enforcement (`limits.ts`).
   - **In-Process Archive Engine (`src/main/archive/archiveEngine.ts`)**: Loads `fasto_archive.dll` / `libfasto_archive.so` / `libfasto_archive.dylib` via `koffi` with an 8 MiB async stack and polls a 32-byte shared atomic `SharedProgress` buffer (`processedBytes`, `totalBytes`, `cancelFlag`, `stageCode`).
   - **Unified Task Manager (`src/main/tasks/taskManager.ts`)**: Schedules downloads and archive jobs (`download`, `archive-extract`, `archive-create`, `archive-test`) under shared lifecycle states (`queued`, `preparing`, `running`, `paused`, `completed`, `failed`, `cancelled`), persists state JSONs under `userData`, auto-detects finished archive downloads, and chains verification + extraction.
   - **Storage & Logging (`src/main/storage/storageManager.ts`, `src/main/logger.ts`)**: Validates destination paths, enforces free-space floors (`keepFreeBytes`), scans/cleans orphaned `.fasto-dl`/`.fasto*` temp files, and rotates logs at `<userData>/logs/fasto.log`.
   - **Browser Bridge (`src/main/browserBridge.ts`)**: Local companion HTTP bridge bound exclusively to `127.0.0.1` plus `fasto://` / `magnet:` link handling (`openLinks.ts`).

2. **Preload & Shared Contract (`src/preload/`, `src/shared/`)**
   - Strongly typed IPC channels (`src/shared/ipc-channels.ts`, `src/shared/ipc-contract.ts`) exposing `window.fasto` cleanly with `contextIsolation: true` and no raw Node access in the renderer.

3. **Native Archive Core (`native/archive-core/src/`)**
   - Streaming parsers and extractors for `ZIP`/`ZIP64`/split-ZIP, `7z` (LZMA/LZMA2/PPMd/BCJ/BCJ2/AES-256), `TAR` (`tar.gz`, `tar.bz2`, `tar.xz`, `tar.zst`), and `RAR4`/`RAR5` (optional `rar` Cargo feature), plus multi-source ZIP/ZIP64 creation (`pack/mod.rs`).
