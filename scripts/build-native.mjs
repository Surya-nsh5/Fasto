import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const crateDir = join(root, 'native', 'archive-core')
const outDir = join(root, 'resources', 'native')

const platformLibName =
  process.platform === 'win32'
    ? 'fasto_archive.dll'
    : process.platform === 'darwin'
      ? 'libfasto_archive.dylib'
      : 'libfasto_archive.so'

const featureFlags = process.env.FASTO_ARCHIVE_NO_RAR === '1' ? [] : ['--features', 'rar']
const cargoArgs = ['build', '--release', ...featureFlags]

const cargoBin =
  process.platform === 'win32' && !process.env.PATH?.includes('.cargo\\bin')
    ? join(process.env.USERPROFILE || '', '.cargo', 'bin', 'cargo.exe')
    : 'cargo'
const executable = existsSync(cargoBin) ? cargoBin : 'cargo'

const env = { ...process.env }
const rustcBin =
  process.platform === 'win32' && !process.env.PATH?.includes('.cargo\\bin')
    ? join(process.env.USERPROFILE || '', '.cargo', 'bin', 'rustc.exe')
    : 'rustc'
let isWindowsGnu = false
if (process.platform === 'win32') {
  try {
    const rustcInfo = execFileSync(existsSync(rustcBin) ? rustcBin : 'rustc', ['-vV'], {
      encoding: 'utf8'
    })
    isWindowsGnu =
      /host:\s*\S*windows-gnu/i.test(rustcInfo) || /windows-gnu/i.test(env.CARGO_BUILD_TARGET || '')
  } catch {
    isWindowsGnu = false
  }
  if (isWindowsGnu) {
    const pkgRoot = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages')
    if (existsSync(pkgRoot)) {
      for (const dir of readdirSync(pkgRoot)) {
        if (dir.startsWith('BrechtSanders.WinLibs')) {
          const candidate = join(pkgRoot, dir, 'mingw64', 'bin')
          if (existsSync(join(candidate, 'gcc.exe'))) {
            env.PATH = `${candidate};${env.PATH || ''}`
            break
          }
        }
      }
    }
    if (!env.RUSTFLAGS) {
      env.RUSTFLAGS =
        '-C link-arg=-Wl,--allow-multiple-definition -C link-arg=-static-libgcc -C link-arg=-static-libstdc++ -C link-arg=-Wl,-Bstatic -C link-arg=-lpthread -C link-arg=-Wl,-Bdynamic'
    }
  }
}

console.log(`[fasto] Building native archive core (${executable} ${cargoArgs.join(' ')})...`)
execFileSync(executable, cargoArgs, {
  cwd: crateDir,
  env,
  stdio: 'inherit'
})

const targetTriple = env.CARGO_BUILD_TARGET?.trim()
const builtPath = targetTriple
  ? join(crateDir, 'target', targetTriple, 'release', platformLibName)
  : join(crateDir, 'target', 'release', platformLibName)
if (!existsSync(builtPath)) {
  throw new Error(`Expected native archive library not found at ${builtPath}`)
}

mkdirSync(outDir, { recursive: true })
const targetPath = join(outDir, platformLibName)
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
if (existsSync(targetPath) && sha256(builtPath) === sha256(targetPath)) {
  console.log(`[fasto] Native archive core is up-to-date at ${targetPath}`)
} else {
  copyFileSync(builtPath, targetPath)
  console.log(`[fasto] Copied native archive core to ${targetPath}`)
}
