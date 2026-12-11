import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const strict = process.argv.includes('--strict')
const explicit = process.argv.slice(2).filter((a) => !a.startsWith('--'))

const defaultTargets = [
  'release/windows/fasto.exe',
  'release/windows/fasto-1.0.0-setup.exe',
  'release/windows/fasto-setup.exe',
  'dist/win-unpacked/fasto.exe',
  'dist/win-unpacked/resources/native/fasto_archive.dll'
]

const targets = (explicit.length > 0 ? explicit : defaultTargets).filter((p) => existsSync(p))

if (targets.length === 0) {
  console.error('[verify-signature] No target Windows executables found to inspect.')
  process.exit(1)
}

if (process.platform !== 'win32') {
  console.log('[verify-signature] Signature inspection is only available on Windows hosts.')
  process.exit(0)
}

const psScript = `
$ErrorActionPreference = 'Stop'
$paths = $env:FASTO_VERIFY_PATHS -split '\\|'
$rows = foreach ($p in $paths) {
  $sig = Get-AuthenticodeSignature -FilePath $p
  $vi = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($p)
  [PSCustomObject]@{
    Path = $p
    Status = $sig.Status.ToString()
    StatusMessage = $sig.StatusMessage
    Signer = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { $null }
    TimeStamper = if ($sig.TimeStamperCertificate) { $sig.TimeStamperCertificate.Subject } else { $null }
    ProductName = $vi.ProductName
    FileDescription = $vi.FileDescription
    FileVersion = $vi.FileVersion
    CompanyName = $vi.CompanyName
  }
}
$rows | ConvertTo-Json -Depth 3
`

const raw = execFileSync(
  'powershell.exe',
  ['-NoProfile', '-NonInteractive', '-Command', psScript],
  {
    env: {
      ...process.env,
      FASTO_VERIFY_PATHS: targets.map((t) => resolve(t)).join('|')
    },
    encoding: 'utf8'
  }
)

const parsed = JSON.parse(raw)
const results = Array.isArray(parsed) ? parsed : [parsed]

let invalidCount = 0
for (const r of results) {
  const signed = r.Status === 'Valid'
  if (!signed) invalidCount += 1
  console.log(`\nArtifact: ${r.Path}`)
  console.log(`  ProductName    : ${r.ProductName || '(none)'}`)
  console.log(`  FileDescription: ${r.FileDescription || '(none)'}`)
  console.log(`  FileVersion    : ${r.FileVersion || '(none)'}`)
  console.log(`  CompanyName    : ${r.CompanyName || '(none)'}`)
  console.log(`  Signature      : ${r.Status}${r.StatusMessage ? ` (${r.StatusMessage})` : ''}`)
  if (r.Signer) console.log(`  Signer         : ${r.Signer}`)
  if (r.TimeStamper) console.log(`  Timestamp      : ${r.TimeStamper}`)
}

if (strict && invalidCount > 0) {
  console.error(
    `\n[verify-signature] STRICT MODE FAILED: ${invalidCount} unsigned or invalid binary(ies).`
  )
  process.exit(1)
}
