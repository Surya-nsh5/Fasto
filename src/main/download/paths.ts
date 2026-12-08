import { app } from 'electron'
import { lstat, mkdir, open, rm, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { MAX_EXTENSION_BYTES, sanitizeFileName } from '../../shared/security'
import { markSparse } from './sparseFile'

export function getDefaultDownloadsDir(): string {
  return app.getPath('downloads')
}

export function getHomeDir(): string {
  return app.getPath('home')
}

// Somewhere to stop rather than spin forever if every candidate is taken
// (or if something outside the app is creating them as fast as we try).
const MAX_NAME_ATTEMPTS = 10_000

export async function pathExists(path: string): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

export async function ensureDirectory(directory: string): Promise<void> {
  try {
    await mkdir(directory, { recursive: true })
  } catch (error) {
    // Windows throws EPERM when trying to mkdir a drive root
    if ((error as NodeJS.ErrnoException).code === 'EPERM') {
      const stats = await stat(directory).catch(() => null)
      if (stats?.isDirectory()) return
    }
    throw error
  }
}

/**
 * The first of `name`, `name (1)`, `name (2)`… in `directory` that is free and that `claim` takes
 * for this download: `claim` returns false to pass on a name, and an EEXIST it throws does too.
 * `suffix` is what claiming adds to a name, room left for it within the 255-byte component limit.
 */
async function claimName(
  directory: string,
  name: string,
  { suffix, extension }: { suffix: string; extension: boolean },
  claim: (candidate: string) => Promise<boolean>
): Promise<string> {
  await ensureDirectory(directory)
  name = sanitizeFileName(name)
  let ext = extension ? extname(name) : ''
  if (Buffer.byteLength(ext) > MAX_EXTENSION_BYTES) ext = ''
  const maxBaseBytes = 255 - Buffer.byteLength(` (9999)${suffix}`) - Buffer.byteLength(ext)
  const baseCharacters = Array.from(ext ? basename(name, ext) : name)
  while (Buffer.byteLength(baseCharacters.join('')) > maxBaseBytes) baseCharacters.pop()
  const base = baseCharacters.join('')

  for (let counter = 0; counter < MAX_NAME_ATTEMPTS; counter += 1) {
    const candidate =
      counter === 0
        ? join(directory, `${base}${ext}`)
        : join(directory, `${base} (${counter})${ext}`)
    if (await pathExists(candidate)) continue
    try {
      if (await claim(candidate)) return candidate
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }

  throw new Error(`Could not find an unused file name for "${name}" in ${directory}`)
}

/**
 * Claims a download by exclusively creating <final name>.fasto-dl. The final name
 * itself does not appear until the file is complete. An existing partial file
 * also claims its corresponding final name, including after a restart.
 */
export async function reserveDestinationPath(directory: string, fileName: string): Promise<string> {
  return claimName(
    directory,
    fileName,
    { suffix: '.fasto-dl', extension: true },
    async (candidate) => {
      const handle = await open(`${candidate}.fasto-dl`, 'wx+')
      await handle.close()
      if (!(await pathExists(candidate))) {
        await markSparse(`${candidate}.fasto-dl`)
        return true
      }
      await rm(`${candidate}.fasto-dl`)
      return false
    }
  )
}

/**
 * Claims the final name itself, by exclusively creating it empty: a torrent is written in place,
 * as torrent clients do, so what's there from the start is its folder (or its one file). Being
 * new, it's this download's alone, never something already in the destination.
 */
export async function claimDestinationPath(
  directory: string,
  name: string,
  folder: boolean
): Promise<string> {
  // A folder's name has no extension to keep last: "Show.S01" goes to "Show.S01 (1)".
  return claimName(directory, name, { suffix: '', extension: !folder }, async (candidate) => {
    if (folder) await mkdir(candidate)
    else await (await open(candidate, 'wx')).close()
    return true
  })
}
