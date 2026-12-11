import { existsSync, readdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const DEFAULT_TIMESTAMP_URL = process.env.FASTO_TIMESTAMP_URL || 'http://timestamp.digicert.com'
const DEFAULT_HASH = process.env.FASTO_SIGN_HASH || 'sha256'

export function findSignTool() {
  const roots = [
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin',
    'C:\\Program Files\\Windows Kits\\10\\bin'
  ]
  for (const root of roots) {
    if (!existsSync(root)) continue
    const versions = readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()
      .reverse()
    for (const ver of versions) {
      const candidate = join(root, ver, 'x64', 'signtool.exe')
      if (existsSync(candidate)) return candidate
    }
    const direct = join(root, 'x64', 'signtool.exe')
    if (existsSync(direct)) return direct
  }
  try {
    const found = execFileSync('where.exe', ['signtool.exe'], { encoding: 'utf8' })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean)
    return found || null
  } catch {
    return null
  }
}

function resolveSigningArgs(tempFiles) {
  const link = process.env.WIN_CSC_LINK || process.env.CSC_LINK || process.env.FASTO_CERT_PATH
  const password =
    process.env.WIN_CSC_KEY_PASSWORD ||
    process.env.CSC_KEY_PASSWORD ||
    process.env.FASTO_CERT_PASSWORD
  const thumbprint = process.env.FASTO_SIGN_THUMBPRINT
  const subject = process.env.FASTO_SIGN_SUBJECT

  if (link) {
    let pfxPath = link
    if (/^data:[^;]+;base64,/i.test(link) || (!existsSync(link) && link.length > 260)) {
      const base64 = link.replace(/^data:[^;]+;base64,/i, '')
      const dir = mkdtempSync(join(tmpdir(), 'fasto-cert-'))
      pfxPath = join(dir, 'cert.pfx')
      writeFileSync(pfxPath, Buffer.from(base64, 'base64'))
      tempFiles.push(dir)
    }
    if (!existsSync(pfxPath)) {
      throw new Error(`Certificate file not found at ${pfxPath}`)
    }
    const args = ['/f', pfxPath]
    if (password) args.push('/p', password)
    return args
  }

  if (thumbprint) {
    const args = ['/sha1', thumbprint.replace(/\s+/g, '')]
    if (process.env.FASTO_SIGN_CSP) args.push('/csp', process.env.FASTO_SIGN_CSP)
    if (process.env.FASTO_SIGN_CONTAINER) args.push('/kc', process.env.FASTO_SIGN_CONTAINER)
    return args
  }

  if (subject) {
    return ['/n', subject]
  }

  return null
}

/**
 * Authenticode signing entrypoint compatible with electron-builder (`win.signtoolOptions.sign`)
 * and standalone CLI usage (`node scripts/sign-windows.mjs <file1> ...`).
 */
export default async function sign(configuration) {
  const targetPath = typeof configuration === 'string' ? configuration : configuration?.path
  if (!targetPath || !existsSync(targetPath)) {
    throw new Error(`Target executable does not exist: ${String(targetPath)}`)
  }

  const tempDirs = []
  try {
    const credArgs = resolveSigningArgs(tempDirs)
    if (!credArgs) {
      if (process.env.FASTO_REQUIRE_SIGN === '1') {
        throw new Error(
          'FASTO_REQUIRE_SIGN=1 is set, but no signing credentials were provided (set CSC_LINK/CSC_KEY_PASSWORD or FASTO_SIGN_THUMBPRINT).'
        )
      }
      console.log(`[sign-windows] Skipping Authenticode sign (no cert configured): ${targetPath}`)
      return
    }

    const signtool = findSignTool()
    if (!signtool) {
      throw new Error(
        'signtool.exe was not found. Install the Windows 10/11 SDK Signing Tools to sign binaries.'
      )
    }

    const args = [
      'sign',
      '/fd',
      DEFAULT_HASH,
      '/tr',
      DEFAULT_TIMESTAMP_URL,
      '/td',
      DEFAULT_HASH,
      '/d',
      'FASTO — Unified Download Manager and Archive Manager',
      '/du',
      'https://github.com/Surya-nsh5/Fasto',
      ...credArgs,
      targetPath
    ]

    execFileSync(signtool, args, { stdio: 'inherit' })
    console.log(`[sign-windows] Signed and timestamped: ${targetPath}`)
  } finally {
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename || '')

if (isCli) {
  const cliArgs = process.argv.slice(2)
  const requireFlag = cliArgs.includes('--require')
  if (requireFlag) process.env.FASTO_REQUIRE_SIGN = '1'
  const files = cliArgs.filter((a) => !a.startsWith('--'))

  const targets =
    files.length > 0
      ? files
      : [
          'dist/win-unpacked/fasto.exe',
          'dist/win-unpacked/resources/native/fasto_archive.dll',
          'dist/fasto.exe',
          'dist/fasto-1.0.0-setup.exe',
          'release/windows/fasto.exe',
          'release/windows/fasto-1.0.0-setup.exe',
          'release/windows/fasto-setup.exe'
        ].filter((p) => existsSync(p))

  for (const target of targets) {
    await sign({ path: resolve(target) })
  }
}
