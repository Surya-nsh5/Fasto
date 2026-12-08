# Security Model & Implemented Protections

This document describes only security controls directly verified in the FASTO codebase (`src/` and `native/archive-core/`).

## 1. Download URL & Filename Boundaries (`src/shared/security.ts`)

- **Scheme & Redirect Validation (`safeHttpUrl`)**: Rejects non-HTTP(S) schemes (`file:`, `javascript:`, `data:`, `ftp:`, `ms-settings:`, empty hosts) on initial URLs and redirect hops before dispatching transfers.
- **Single-Component Filename Sanitization (`sanitizeFileName`)**: Strips path separators (`/` and `\`), control characters, NTFS alternative data stream colons and Windows reserved characters/device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`9`, `LPT1`–`9`), and traversal segments (`.`, `..`).
- **Automated Verification**: Covered by `npm run test:security` ([`tests/security.test.mts`](../tests/security.test.mts)).

## 2. Archive Extraction Safety (`native/archive-core/`)

- **Path Traversal & Zip-Slip Protection**: Native extraction and packing normalize and validate entry names, refusing path escapes (`..`), rooted/drive-qualified targets, or names that collide/normalize unexpectedly across case-insensitive filesystems.
- **Incomplete-Download Guard (`src/main/tasks/taskManager.ts`)**: Refuses to detect or extract incomplete `.fasto-dl` staging files or unfinished downloads (`status !== 'completed'`).
- **Disk-Space Safety (`keepFreeBytes`)**: Checks free space before writing or unpacking so extraction stops cleanly instead of filling the target volume.

## 3. Browser & IPC Isolation

- **Loopback-Only Companion Bridge (`src/main/browserBridge.ts`)**: Binds strictly to `127.0.0.1` with origin validation rather than listening on `0.0.0.0`.
- **Renderer Sandboxing (`src/preload/index.ts`, `src/renderer/index.html`)**: Uses `contextBridge` with a strict Content Security Policy (`default-src 'self'; script-src 'self'; img-src 'self' data:`).
- **Packaged Test-Knob Lockout (`src/main/testKnobs.ts`)**: Environment test overrides (`FASTO_E2E_*`, `FASTO_USER_DATA`) are ignored whenever `app.isPackaged === true`.

## 4. Credential & Log Handling

- **Credential Sealing (`src/main/settings.ts`, `src/main/download/nzb/usenetServer.ts`)**: Proxy and Usenet server passwords use Electron `safeStorage` OS keychain encryption when available (falling back to session-only memory with user notice when no keychain exists).
- **Log Redaction (`redactSecrets`)**: Strips URL userinfo (`user:pass@`), secret query parameters (`token=`, `sig=`, `password=`, `api_key=`, etc.), `Authorization`/`Cookie` headers, and `Bearer`/`Basic` tokens before writing logs or surfacing diagnostics.

## 5. Supply Chain & SBOM

- Production dependency auditing runs via `npm run audit` (`npm audit --omit=dev`).
- Known transitive advisory (`GHSA-2p57-rm9w-gvfp` in `ip`, pulled in via `webtorrent` -> `torrent-discovery` -> `bittorrent-tracker`): `ip.isPublic()` SSRF categorization affects WebTorrent tracker/peer discovery when parsing untrusted peer/tracker IP strings; upstream `webtorrent@3.0.21` has no non-breaking update without a major downgrade.
- Machine-readable CycloneDX component inventory is stored at [`docs/sbom.cdx.json`](sbom.cdx.json).

## 6. Reporting Security Issues

If you discover a security vulnerability in FASTO, please report it responsibly through the repository's private security advisory channel or open a redacted report with reproduction steps without publishing exploit payloads publicly before maintainers can respond.
