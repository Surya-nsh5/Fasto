# FASTO Windows Code Signing & SmartScreen Trust Guide

## 1. Why Unsigned Windows Releases Trigger SmartScreen ("Unknown publisher")

When distributing Windows installers or executables such as `fasto-1.0.0-setup.exe` or `fasto.exe`:

- **Publisher: Unknown publisher** appears whenever an executable has no valid **Authenticode** digital signature from a publicly trusted Certificate Authority (CA).
- **Microsoft Defender SmartScreen ("Windows protected your PC")** evaluates both **cryptographic publisher identity** and **download/execution reputation**:
  - New or freshly compiled binaries have no SmartScreen reputation yet, even when completely clean.
  - Adding an **Authenticode certificate** establishes a verified cryptographic identity (`Publisher` field replaces `Unknown publisher`) and lets SmartScreen accumulate reputation across versions signed by the same publisher identity.
  - Note: Even a freshly issued OV certificate does **not** guarantee instant SmartScreen reputation on day one; reputation builds with download volume or immediately improves with **EV code signing** / **Microsoft Trusted Signing**, plus clean distribution history.

FASTO never disables SmartScreen, Windows Defender, or Smart App Control, and never bypasses Windows security prompts.

---

## 2. Authenticode Preparation Built Into FASTO

FASTO is configured for zero-secret, environment-driven Authenticode signing:

- [`electron-builder.yml`](../electron-builder.yml) configures:
  - `win.executableName: fasto`
  - `win.requestedExecutionLevel: asInvoker` (no unnecessary administrator UAC elevation)
  - `win.signAndEditExecutable: true`
  - `win.signtoolOptions.sign: scripts/sign-windows.mjs` with `signingHashAlgorithms: [sha256]` and RFC 3161 timestamping (`http://timestamp.digicert.com`)
  - `nsis.deleteAppDataOnUninstall: false` (preserves user download/archive state on upgrades or uninstall)
- [`scripts/sign-windows.mjs`](../scripts/sign-windows.mjs) automatically signs `fasto.exe`, unpacked native libraries (`fasto_archive.dll`), and installers when certificate credentials are supplied via environment variables.
- [`scripts/verify-signature.mjs`](../scripts/verify-signature.mjs) verifies embedded version metadata and Authenticode signature validity on built binaries.

---

## 3. Signing Modes Supported

Install the **Windows 10/11 SDK Signing Tools** (`signtool.exe`) on your release/CI machine, then configure one of the options below (never commit `.pfx` files, tokens, or passwords to Git):

### Option A — OV / EV PKCS#12 (`.pfx`) via CI/Local Environment Variables

```powershell
$env:WIN_CSC_LINK = "C:\secure\fasto-signing.pfx"   # or base64-encoded PFX content
$env:WIN_CSC_KEY_PASSWORD = "<certificate-password>"
$env:FASTO_TIMESTAMP_URL = "http://timestamp.digicert.com"
npm run build:win
npm run verify:sig:strict
```

### Option B — Hardware Security Token / EV Certificate in Windows Cert Store

Plug in your CA-issued hardware token (e.g., DigiCert, Sectigo, GlobalSign):

```powershell
$env:FASTO_SIGN_THUMBPRINT = "<40-char-sha1-thumbprint>"
$env:FASTO_TIMESTAMP_URL = "http://timestamp.digicert.com"
npm run build:win
npm run verify:sig:strict
```

### Signing Existing Unsigned Release Artifacts

```powershell
node scripts/sign-windows.mjs --require release/windows/fasto.exe release/windows/fasto-1.0.0-setup.exe release/windows/fasto-setup.exe
node scripts/verify-signature.mjs --strict
```

---

## 4. Building SmartScreen Reputation & Handling False Positives Legitimately

1. **Consistent Official Distribution**: Publish releases strictly through GitHub Releases (`https://github.com/Surya-nsh5/Fasto/releases`) with matching SHA-256 checksums (`SHA256SUMS.txt`).
2. **Microsoft Security Intelligence Submission**: If Microsoft Defender or SmartScreen flags a legitimately signed release binary as unrecognized or false positive:
   - Submit the exact signed binary to Microsoft at <https://www.microsoft.com/en-us/wdsi/filesubmission> as a **Software developer** ("Incorrectly detected as malware/PUA").
   - Track analyst review status in the submission portal until Microsoft updates its definitions/reputation store.
3. **Never ship self-signed certificates** in public releases: self-signed certs are untrusted on end-user machines and still trigger warnings.
