import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32') {
  process.exit(0)
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const electronExe = join(root, 'node_modules', 'electron', 'dist', 'electron.exe')
const rceditExe = join(root, 'node_modules', 'electron-winstaller', 'vendor', 'rcedit.exe')
const iconIco = join(root, 'build', 'icon.ico')

if (!existsSync(electronExe) || !existsSync(rceditExe) || !existsSync(iconIco)) {
  process.exit(0)
}

try {
  execFileSync(
    rceditExe,
    [
      electronExe,
      '--set-icon',
      iconIco,
      '--set-version-string',
      'ProductName',
      'FASTO',
      '--set-version-string',
      'FileDescription',
      'FASTO'
    ],
    { stdio: 'ignore' }
  )
} catch {
  // Ignore if Electron binary is currently running in another session.
}
