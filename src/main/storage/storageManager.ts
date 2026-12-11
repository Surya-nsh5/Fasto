import { lstat, mkdir, readdir, rm, stat, statfs } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { app } from 'electron'
import type { StorageOverview } from '../../shared/types'
import { getDefaultDownloadsDir } from '../download/paths'
import { logger, logsDirPath } from '../logger'
import { loadSettings } from '../settings'

export interface DiskSpaceCheck {
  ok: boolean
  freeBytes: number | null
  totalBytes: number | null
  requiredBytes: number
  reserveBytes: number
  reason?: string
}

export function defaultArchiveOutputDir(): string {
  return join(getDefaultDownloadsDir(), 'FASTO Extracted')
}

export function defaultTempDir(): string {
  return join(app.getPath('userData'), 'temp')
}

export function taskDbDir(): string {
  return join(app.getPath('userData'), 'tasks')
}

export function configDir(): string {
  return app.getPath('userData')
}

export async function resolveStorageDirs(): Promise<{
  downloadsDir: string
  archiveOutputDir: string
  tempDir: string
  logsDir: string
  taskDbDir: string
}> {
  const settings = await loadSettings()
  const downloadsDir =
    settings.defaultDestinationDir || settings.destinationDir || getDefaultDownloadsDir()
  const archiveOutputDir = settings.archiveOutputDir || downloadsDir
  const tempDir = settings.tempDir || defaultTempDir()
  return {
    downloadsDir,
    archiveOutputDir,
    tempDir,
    logsDir: logsDirPath(),
    taskDbDir: taskDbDir()
  }
}

export async function ensureStorageLayout(): Promise<void> {
  const dirs = await resolveStorageDirs()
  await Promise.all([
    mkdir(dirs.tempDir, { recursive: true }).catch(() => {}),
    mkdir(join(dirs.tempDir, 'extract'), { recursive: true }).catch(() => {}),
    mkdir(dirs.logsDir, { recursive: true }).catch(() => {}),
    mkdir(dirs.taskDbDir, { recursive: true }).catch(() => {})
  ])
}

export async function validateDestinationPath(targetPath: string): Promise<{
  valid: boolean
  resolved: string
  error?: string
}> {
  if (!targetPath || !targetPath.trim()) {
    return { valid: false, resolved: '', error: 'Destination path cannot be empty.' }
  }
  if (!isAbsolute(targetPath)) {
    return { valid: false, resolved: targetPath, error: 'Destination path must be absolute.' }
  }
  const resolved = resolve(targetPath)
  try {
    const st = await lstat(resolved)
    if (!st.isDirectory()) {
      return {
        valid: false,
        resolved,
        error: 'Destination path exists and is not a folder.'
      }
    }
    return { valid: true, resolved }
  } catch {
    // Directory does not exist yet — walk up to verify an ancestor directory exists
    let cur = resolved
    while (true) {
      const parent = resolve(cur, '..')
      if (parent === cur) break
      try {
        const pst = await stat(parent)
        if (pst.isDirectory()) return { valid: true, resolved }
        return {
          valid: false,
          resolved,
          error: `Parent path "${parent}" is not a directory.`
        }
      } catch {
        cur = parent
      }
    }
    return { valid: false, resolved, error: 'Invalid destination drive or root path.' }
  }
}

export async function getDriveSpace(
  dir: string
): Promise<{ freeBytes: number | null; totalBytes: number | null }> {
  let probe = resolve(dir)
  for (let i = 0; i < 6; i++) {
    try {
      const stats = await statfs(probe)
      return {
        freeBytes: stats.bavail * stats.bsize,
        totalBytes: stats.blocks * stats.bsize
      }
    } catch {
      const parent = resolve(probe, '..')
      if (parent === probe) break
      probe = parent
    }
  }
  return { freeBytes: null, totalBytes: null }
}

export async function checkDiskSpace(
  targetDir: string,
  requiredBytes: number,
  reserveBytes = 0
): Promise<DiskSpaceCheck> {
  const { freeBytes, totalBytes } = await getDriveSpace(targetDir)
  if (freeBytes === null) {
    return {
      ok: true,
      freeBytes: null,
      totalBytes: null,
      requiredBytes,
      reserveBytes
    }
  }
  const needed = Math.max(0, requiredBytes) + Math.max(0, reserveBytes)
  if (freeBytes < needed) {
    return {
      ok: false,
      freeBytes,
      totalBytes,
      requiredBytes,
      reserveBytes,
      reason: `Insufficient disk space on destination drive: need ${needed} bytes, ${freeBytes} bytes free.`
    }
  }
  return { ok: true, freeBytes, totalBytes, requiredBytes, reserveBytes }
}

async function folderBytes(dir: string): Promise<number> {
  let total = 0
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    const fileStats = entries
      .filter((entry) => entry.isFile())
      .map((entry) => stat(join(dir, entry.name)).catch(() => null))
    const subDirs = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => folderBytes(join(dir, entry.name)))
    const [stats, subSizes] = await Promise.all([Promise.all(fileStats), Promise.all(subDirs)])
    for (const st of stats) {
      if (st) total += st.size
    }
    for (const sz of subSizes) total += sz
  } catch {
    // Missing or unreadable dir returns 0
  }
  return total
}

const OVERVIEW_CACHE_TTL_MS = 4000
let overviewCache: { value: StorageOverview; at: number } | null = null
let inFlightOverview: Promise<StorageOverview> | null = null

export function invalidateStorageCache(): void {
  overviewCache = null
}

export async function cleanupOrphanedTempWorkspaces(activeTaskIds: Set<string>): Promise<number> {
  const { tempDir } = await resolveStorageDirs()
  let freed = 0
  try {
    const entries = await readdir(tempDir, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name === 'extract') continue
      if (activeTaskIds.has(entry.name)) continue
      const full = join(tempDir, entry.name)
      freed += await folderBytes(full)
      await rm(full, { recursive: true, force: true }).catch(() => {})
    }
    const extractDir = join(tempDir, 'extract')
    const extractEntries = await readdir(extractDir, { withFileTypes: true }).catch(() => [])
    for (const entry of extractEntries) {
      if (activeTaskIds.has(entry.name)) continue
      const full = join(extractDir, entry.name)
      freed += await folderBytes(full)
      await rm(full, { recursive: true, force: true }).catch(() => {})
    }
  } catch (err) {
    logger.warn('storage', 'Failed cleaning orphaned temp workspaces', err)
  }
  if (freed > 0) {
    invalidateStorageCache()
    logger.info('storage', `Cleaned ${freed} bytes of orphaned temp data`)
  }
  return freed
}

export async function getStorageOverview(): Promise<StorageOverview> {
  const now = Date.now()
  if (overviewCache && now - overviewCache.at < OVERVIEW_CACHE_TTL_MS) {
    return overviewCache.value
  }
  if (inFlightOverview) return inFlightOverview

  inFlightOverview = (async () => {
    const dirs = await resolveStorageDirs()
    const [dlSpace, archSpace, tempSizeBytes, logSizeBytes] = await Promise.all([
      getDriveSpace(dirs.downloadsDir),
      getDriveSpace(dirs.archiveOutputDir),
      folderBytes(dirs.tempDir),
      folderBytes(dirs.logsDir)
    ])
    const value: StorageOverview = {
      ...dirs,
      downloadsFreeBytes: dlSpace.freeBytes,
      downloadsTotalBytes: dlSpace.totalBytes,
      archiveFreeBytes: archSpace.freeBytes,
      archiveTotalBytes: archSpace.totalBytes,
      tempSizeBytes,
      logSizeBytes
    }
    overviewCache = { value, at: Date.now() }
    return value
  })().finally(() => {
    inFlightOverview = null
  })

  return inFlightOverview
}
