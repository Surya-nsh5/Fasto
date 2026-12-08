# Third-Party Open-Source Notices and Attribution

FASTO is licensed by **FASTO Author & Contributors** under the [MIT License](LICENSE). Compiled distributions of FASTO bundle third-party libraries, native codecs, fonts, and the Electron runtime, each governed by its own license terms. Full machine-readable component metadata is also recorded in [`docs/sbom.cdx.json`](docs/sbom.cdx.json).

---

## 1. Special License Obligations & Distribution Review Flags

Before redistributing compiled FASTO binaries (`fasto.exe`, installers, or archive libraries), note the following non-MIT terms:

| Component                                   | Version  | License                                                        | Obligation / Restriction                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------- | -------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`unrar-ng-sys` (Alexander Roshal UnRAR)** | `0.7.7`  | **UnRAR Freeware License** (Rust wrapper: `MIT OR Apache-2.0`) | **Extraction-only restriction**: UnRAR source code may be distributed inside software to read/extract `.rar` archives free of charge, **must not** be used to develop a RAR-compatible archiver or re-create RAR compression, and **must** retain the UnRAR license notice ([`licenses/LICENSE-UNRAR`](licenses/LICENSE-UNRAR)). Incompatible with FSF GPL-only projects; compatible with FASTO's MIT license. _(Can be omitted from native builds by setting `FASTO_ARCHIVE_NO_RAR=1`.)_ |
| **`node-datachannel`** (via `webtorrent`)   | `0.32.3` | **MPL-2.0**                                                    | **File-level weak copyleft**: Any modifications to `node-datachannel` source files must be made available under MPL-2.0 ([`licenses/LICENSE-MPL-2.0`](licenses/LICENSE-MPL-2.0)), and notice of MPL-2.0 availability must accompany distributed binaries.                                                                                                                                                                                                                                 |
| **`libbz2-rs-sys`**                         | `0.2.7`  | **bzip2-1.0.6**                                                | BSD-like permissive notice license; retain copyright and disclaimer in redistributions.                                                                                                                                                                                                                                                                                                                                                                                                   |
| **`r-efi`**                                 | `7.2.0`  | **MIT OR Apache-2.0 OR LGPL-2.1-or-later**                     | Used under its permissive `MIT` / `Apache-2.0` license option (`windows` / `linux` compilation).                                                                                                                                                                                                                                                                                                                                                                                          |
| **`ppmd-rust`**                             | `1.5.2`  | **CC0-1.0 OR MIT-0**                                           | Public-domain equivalent / zero-clause permissive.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **`expand-template`** (transitive NPM)      | `2.0.3`  | **(MIT OR WTFPL)**                                             | Used under its standard `MIT` option.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

---

## 2. Production JavaScript / Electron Dependencies (`package-lock.json`)

218 production packages are resolved cleanly in `package-lock.json` (`177 MIT`, `21 Apache-2.0`, `11 ISC`, `2 BlueOak-1.0.0`, `1 BSD-2-Clause`, `1 BSD-3-Clause`, `1 Unlicense`, `1 MPL-2.0`, `1 (MIT OR WTFPL)`, `1 (BSD-2-Clause OR MIT OR Apache-2.0)`, `1 legacy MIT` (`limiter`)).

| Package                     | Version   | License                    | Copyright / Author                | Repository                                        | Redistribution Obligation                                        |
| --------------------------- | --------- | -------------------------- | --------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| `electron`                  | `44.12.1` | `MIT` (+ Chromium notices) | Electron Community / GitHub Inc.  | `https://github.com/electron/electron`            | Retain `LICENSE` & `LICENSES.chromium.html` in packaged apps     |
| `react` / `react-dom`       | `19.2.1`  | `MIT`                      | Meta Platforms, Inc.              | `https://github.com/facebook/react`               | Retain copyright & MIT text                                      |
| `@base-ui/react`            | `1.9.0`   | `MIT`                      | MUI Team                          | `https://github.com/mui/base-ui`                  | Retain copyright & MIT text                                      |
| `@electron-toolkit/preload` | `3.0.2`   | `MIT`                      | Alex Wei                          | `https://github.com/alex8088/electron-toolkit`    | Retain copyright & MIT text                                      |
| `@electron-toolkit/utils`   | `4.0.0`   | `MIT`                      | Alex Wei                          | `https://github.com/alex8088/electron-toolkit`    | Retain copyright & MIT text                                      |
| `koffi`                     | `2.16.4`  | `MIT`                      | Niels Martignène                  | `https://github.com/Koromix/koffi`                | Retain copyright & MIT text                                      |
| `webtorrent`                | `3.0.21`  | `MIT`                      | WebTorrent LLC                    | `https://github.com/webtorrent/webtorrent`        | Retain copyright & MIT text (bundles `node-datachannel` MPL-2.0) |
| `parse-torrent`             | `11.0.24` | `MIT`                      | WebTorrent LLC                    | `https://github.com/webtorrent/parse-torrent`     | Retain copyright & MIT text                                      |
| `bittorrent-peerid`         | `2.0.2`   | `MIT`                      | WebTorrent LLC                    | `https://github.com/webtorrent/bittorrent-peerid` | Retain copyright & MIT text                                      |
| `fs-chunk-store`            | `5.0.1`   | `MIT`                      | Feross Aboukhadijeh               | `https://github.com/webtorrent/fs-chunk-store`    | Retain copyright & MIT text                                      |
| `node-datachannel`          | `0.32.3`  | `MPL-2.0`                  | Murat Doğan & contributors        | `https://github.com/murat-dogan/node-datachannel` | Retain MPL-2.0 notice; share modifications to MPL files          |
| `zustand`                   | `5.1.0`   | `MIT`                      | Paul Henschel                     | `https://github.com/pmndrs/zustand`               | Retain copyright & MIT text                                      |
| `lucide-react`              | `1.88.0`  | `ISC`                      | Eric Fennis & Lucide Contributors | `https://github.com/lucide-icons/lucide`          | Retain copyright & ISC notice                                    |
| `class-variance-authority`  | `0.7.1`   | `Apache-2.0`               | Joe Bell                          | `https://github.com/joe-bell/cva`                 | Retain Apache-2.0 license & notices                              |
| `cn`                        | `0.3.3`   | `MIT`                      | shadcn-ui                         | `https://github.com/shadcn-ui/cn`                 | Retain copyright & MIT text                                      |
| `date-fns`                  | `4.4.0`   | `MIT`                      | date-fns contributors             | `https://github.com/date-fns/date-fns`            | Retain copyright & MIT text                                      |
| `react-day-picker`          | `10.0.2`  | `MIT`                      | Giampaolo Bellavite               | `https://github.com/gpbl/react-day-picker`        | Retain copyright & MIT text                                      |
| `big-integer`               | `1.6.52`  | `Unlicense`                | Peter Olson                       | `https://github.com/peterolson/BigInteger.js`     | Public domain dedication                                         |
| `default-gateway`           | `7.2.2`   | `BSD-2-Clause`             | silverwind                        | `https://github.com/silverwind/default-gateway`   | Retain BSD-2-Clause notice                                       |
| `graceful-fs`               | `4.2.12`  | `BlueOak-1.0.0`            | Isaac Z. Schlueter                | `https://github.com/isaacs/node-graceful-fs`      | Retain notice & disclaimer                                       |
| `sax`                       | `1.6.1`   | `BlueOak-1.0.0`            | Isaac Z. Schlueter                | `https://github.com/isaacs/sax-js`                | Retain notice & disclaimer                                       |
| `limiter`                   | `1.1.5`   | `MIT`                      | John Hurliman                     | `https://github.com/jhurliman/node-rate-limiter`  | Retain copyright & MIT text                                      |

---

## 3. Native Rust Archive Core Dependencies (`native/archive-core/Cargo.toml`)

Compiled into `fasto_archive.dll` / `libfasto_archive.so` / `libfasto_archive.dylib`:

| Crate                             | Version                                 | License                                          | Authors / Copyright                                         | Repository                                              |
| --------------------------------- | --------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------- |
| `zip`                             | `9.9.0`                                 | `MIT`                                            | Mathijs van de Nes, Marli Frost, Ryan Levick, Chris Hennick | `https://github.com/zip-rs/zip2`                        |
| `sevenz-rust2`                    | `0.25.0`                                | `Apache-2.0`                                     | hasenbanck & contributors                                   | `https://github.com/hasenbanck/sevenz-rust`             |
| `lzma-rust2`                      | `0.25.0`                                | `Apache-2.0`                                     | hasenbanck & contributors                                   | `https://github.com/hasenbanck/lzma-rust2`              |
| `tar`                             | `0.4.46`                                | `MIT OR Apache-2.0`                              | Alex Crichton & composefs contributors                      | `https://github.com/composefs/tar-rs`                   |
| `flate2`                          | `1.1.11`                                | `MIT OR Apache-2.0`                              | Alex Crichton, Josh Triplett                                | `https://github.com/rust-lang/flate2-rs`                |
| `libz-rs-sys`                     | `0.6.9`                                 | `Zlib`                                           | Trifecta Tech Foundation                                    | `https://github.com/trifectatechfoundation/zlib-rs`     |
| `bzip2`                           | `0.6.1`                                 | `MIT OR Apache-2.0`                              | Trifecta Tech Foundation                                    | `https://github.com/trifectatechfoundation/bzip2-rs`    |
| `libbz2-rs-sys`                   | `0.2.7`                                 | `bzip2-1.0.6`                                    | Trifecta Tech Foundation                                    | `https://github.com/trifectatechfoundation/libbzip2-rs` |
| `zstd` / `zstd-sys`               | `0.14.5` / `2.2.0`                      | `BSD-3-Clause` / `BSD-3-Clause AND BSD-2-Clause` | Alexandre Bury / Meta (zstd)                                | `https://github.com/gyscos/zstd-rs`                     |
| `brotli` / `brotli-decompressor`  | `9.1.5` / `6.4.2`                       | `BSD-3-Clause AND MIT`                           | Daniel Reiter Horn & The Brotli Authors                     | `https://github.com/dropbox/rust-brotli`                |
| `ppmd-rust`                       | `1.5.2`                                 | `CC0-1.0 OR MIT-0`                               | hasenbanck                                                  | `https://github.com/hasenbanck/ppmd-rust`               |
| `rayon`                           | `1.12.0`                                | `MIT OR Apache-2.0`                              | Rayon Developers                                            | `https://github.com/rayon-rs/rayon`                     |
| `serde` / `serde_json`            | `1.0.229` / `1.0.157`                   | `MIT OR Apache-2.0`                              | Erick Tryzelaar, David Tolnay                               | `https://github.com/serde-rs/serde`                     |
| `anyhow`                          | `1.0.105`                               | `MIT OR Apache-2.0`                              | David Tolnay                                                | `https://github.com/dtolnay/anyhow`                     |
| `crc32fast`                       | `1.5.6`                                 | `MIT OR Apache-2.0`                              | Sam Rijs, Alex Crichton                                     | `https://github.com/srijs/rust-crc32fast`               |
| `fs4`                             | `1.1.1`                                 | `MIT OR Apache-2.0`                              | Dan Burkert, Al Liu                                         | `https://github.com/al8n/fs4`                           |
| `unicode-normalization`           | `0.1.26`                                | `(MIT OR Apache-2.0) AND Unicode-3.0`            | kwantam, Manish Goregaokar                                  | `https://github.com/unicode-rs/unicode-normalization`   |
| `aes` / `cbc` / `pbkdf2` / `sha2` | `0.9.4` / `0.2.1` / `0.13.0` / `0.11.3` | `MIT OR Apache-2.0`                              | RustCrypto Developers                                       | `https://github.com/RustCrypto`                         |
| `unrar-ng-sys`                    | `0.7.7`                                 | `MIT OR Apache-2.0` + **UnRAR Freeware**         | Danyel Bayraktar, ttys3; UnRAR © Alexander L. Roshal        | `https://github.com/ttys3/unrar.rs`                     |
| `windows-sys`                     | `0.61.2` / `0.101.0`                    | `MIT OR Apache-2.0`                              | Microsoft Corporation                                       | `https://github.com/microsoft/windows-rs`               |
| `libc`                            | `0.2.191`                               | `MIT OR Apache-2.0`                              | Rust Developers                                             | `https://github.com/rust-lang/libc`                     |

---

## 4. Bundled Typography, Icons & Runtime Notices

- **Manrope Variable Font** (`src/renderer/src/assets/fonts/Manrope-Variable.woff2`): SIL Open Font License 1.1.
- **Roboto Mono Variable Font** (`src/renderer/src/assets/fonts/RobotoMono-Variable.woff2`): Apache License 2.0 ([`licenses/LICENSE-APACHE-2.0`](licenses/LICENSE-APACHE-2.0)).
- **Lucide Icons** (`lucide-react`): ISC License.
- **Chromium & Node.js**: Bundled by Electron 44 (`LICENSES.chromium.html` shipped alongside packaged binaries).

---

## 5. Upstream Architecture Attribution

FASTO derives parts of its download orchestration architecture from upstream open-source **Plexo** (MIT License) and parts of its streaming archive core from upstream open-source **HatchZip** (MIT OR Apache-2.0 License). All copyright notices in bundled license files are retained in [`licenses/`](licenses/).
