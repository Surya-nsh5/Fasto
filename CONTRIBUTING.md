# Contributing to FASTO

Thank you for your interest in contributing to **FASTO**. Contributions are welcome under the repository's [MIT License](LICENSE).

## Prerequisites

- **Node.js 22+** and **npm**
- **Rust toolchain (`rustc` / `cargo`)** if modifying `native/archive-core`
  - **Windows**: `x86_64-pc-windows-gnu` (MinGW-w64 UCRT GCC on `PATH`) or MSVC toolchain
  - **Linux**: GCC/Clang build essentials + standard system headers (`libudev`, GTK3, NSS)

## Local Setup

```bash
npm install
npm run build
npm run dev
```

If `resources/native/fasto_archive.dll` (or `.so` / `.dylib`) is already present and you only change TypeScript/React files, `npm run build:app` skips rebuilding Rust.

## Verification Checklist

Run the full verification suite before opening a pull request:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test:unit
npm run test:security
npm run test:e2e
```

If you modify Rust code in `native/archive-core`:

```bash
cd native/archive-core
cargo test --lib --features rar
```

## Coding & Licensing Guidelines

1. Match formatting rules enforced by Prettier (`.prettierrc.yaml`) and ESLint (`eslint.config.mjs`).
2. Keep main-process secrets, URL parsing, and filenames routed through `src/shared/security.ts` and `src/main/logger.ts`.
3. Do not add dependencies with incompatible licenses without updating `THIRD_PARTY_NOTICES.md` and `licenses/`.
4. Keep user-facing text, assets, and packaging metadata consistently branded as **FASTO**.
