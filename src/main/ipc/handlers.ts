import { stat, statfs } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import {
  app,
  clipboard,
  dialog,
  ipcMain,
  nativeTheme,
  powerMonitor,
  shell,
  type BrowserWindow,
  type IpcMainInvokeEvent
} from 'electron'
import { IpcChannels } from '../../shared/ipc-channels'
import type { IpcContract } from '../../shared/ipc-contract'
import {
  ARCHIVE_TASKS_AT_ONCE,
  DEFAULT_ARCHIVE_KEEP_FREE,
  DEFAULT_SLOW_MODE_SPEED,
  DOWNLOADS_AT_ONCE,
  UNIFIED_TASKS_AT_ONCE,
  type InitialState,
  type ThemeSource
} from '../../shared/types'
import { ArchiveEngine } from '../archive/archiveEngine'
import { DownloadManager } from '../download/downloadManager'
import { listHistory } from '../download/history'
import { testUsenetServer } from '../download/nzb/nntp'
import {
  loadUsenetServer,
  saveUsenetBackup,
  saveUsenetServer,
  serverFromInput,
  viewOf
} from '../download/nzb/usenetServer'
import { getDefaultDownloadsDir, getHomeDir, pathExists } from '../download/paths'
import { probeUrl } from '../download/probe'
import { onMagnetCheckStatus } from '../download/torrent/metadata'
import { getRecentLogs, logger } from '../logger'
import { deviceBindingSupported } from '../network/deviceBinding'
import { NetworkMonitor } from '../network/interfaces'
import { setNotificationsEnabled } from '../notifications'
import { pendingLink, pendingLinks, releaseLink } from '../openLinks'
import {
  canSealPasswords,
  carryOverNetworkPreferences,
  loadSettings,
  networkPreferencesForWindow,
  saveSettings
} from '../settings'
import {
  cleanupOrphanedTempWorkspaces,
  defaultTempDir,
  getStorageOverview
} from '../storage/storageManager'
import { TaskManager } from '../tasks/taskManager'

async function openNetworkSettings(): Promise<void> {
  if (process.platform === 'win32') {
    await shell.openExternal('ms-settings:network-status')
  } else if (process.platform === 'darwin') {
    await shell.openExternal('x-apple.systempreferences:com.apple.preference.network')
  } else if (process.platform === 'linux') {
    try {
      const { execFile } = await import('node:child_process')
      // Fixed programs and argument arrays, never a shell string.
      execFile('gnome-control-center', ['network'], () => {
        execFile('nm-connection-editor', [], () => {})
      })
    } catch {
      // Best-effort
    }
  }
}

const DESTINATION_CHECK_MS = 300

function requirePathString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.includes('\0')) {
    throw new Error(`Invalid ${label} path`)
  }
  return value
}

async function freeSpace(dir: string): Promise<number | null> {
  if (typeof dir !== 'string' || dir.trim().length === 0 || dir.includes('\0')) return null
  try {
    const stats = await statfs(dir)
    return stats.bavail * stats.bsize
  } catch {
    return null
  }
}

export function registerIpcHandlers(getWindow: () => BrowserWindow | null): {
  manager: DownloadManager
  taskManager: TaskManager
  networks: NetworkMonitor
} {
  const networks = new NetworkMonitor(async (list) => {
    try {
      if (await carryOverNetworkPreferences(list)) await manager.applySettings(await loadSettings())
    } catch (error) {
      logger.warn('preferences', 'Carrying network settings over failed', error)
    }
    manager.networksChanged()
    const window = getWindow()
    if (window && !window.isDestroyed()) window.webContents.send(IpcChannels.networksChanged, list)
  })

  const manager = new DownloadManager(getWindow, networks)
  const archiveEngine = new ArchiveEngine()
  const taskManager = new TaskManager(getWindow, manager, archiveEngine)
  const updateNetworkActivity = (): void => {
    networks.setActive(manager.activeDownloadCount() > 0 || taskManager.activeArchiveCount() > 0)
  }
  manager.onStateChange = (state) => {
    taskManager.onDownloadState(state)
    updateNetworkActivity()
  }
  taskManager.onActiveChange = () => updateNetworkActivity()

  function handle<K extends keyof IpcContract>(
    channel: K,
    listener: (
      event: IpcMainInvokeEvent,
      ...args: IpcContract[K]['args']
    ) => IpcContract[K]['result'] | Promise<IpcContract[K]['result']>
  ): void {
    ipcMain.handle(IpcChannels[channel], async (event, ...args: IpcContract[K]['args']) => {
      // Only FASTO's own window may drive privileged main-process operations.
      const window = getWindow()
      if (!window || window.isDestroyed() || event.sender !== window.webContents) {
        logger.warn('ipc', `Rejected ${channel} from an unrecognized sender`)
        throw new Error('Unauthorized IPC sender')
      }
      try {
        return await listener(event, ...args)
      } catch (error) {
        logger.error('ipc', `Channel ${channel} failed`, error)
        throw error
      }
    })
  }

  powerMonitor.on('resume', () => {
    manager.systemResumed()
    void networks.refresh()
  })

  handle('listInterfaces', () => networks.refresh())

  const bindingSupport = deviceBindingSupported()
  handle('deviceBindingSupported', async () => bindingSupport)

  const currentThemeSource = (): ThemeSource => nativeTheme.themeSource

  handle('updateSettings', async (_event, patch) => {
    if (
      patch?.themeSource === 'light' ||
      patch?.themeSource === 'dark' ||
      patch?.themeSource === 'system'
    ) {
      nativeTheme.themeSource = patch.themeSource
    }
    await saveSettings(patch)
    const saved = await loadSettings()
    if (typeof saved.notificationsEnabled === 'boolean') {
      setNotificationsEnabled(saved.notificationsEnabled)
    }
    await manager.applySettings(saved)
    taskManager.applySettings(saved)
  })

  ipcMain.on(IpcChannels.getInitialState, async (event) => {
    try {
      const settings = await loadSettings()
      if (typeof settings.notificationsEnabled === 'boolean') {
        setNotificationsEnabled(settings.notificationsEnabled)
      }
      const { destinationDir, defaultDestinationDir } = settings
      const effectiveDir = defaultDestinationDir ?? destinationDir
      const destinationExists =
        effectiveDir !== undefined &&
        (await Promise.race([
          stat(effectiveDir).then(
            (stats) => stats.isDirectory(),
            () => false
          ),
          new Promise<boolean>((resolve) => setTimeout(resolve, DESTINATION_CHECK_MS, false))
        ]))
      const homeDir = getHomeDir()
      const downloadsDir = getDefaultDownloadsDir()
      event.returnValue = {
        downloadSchedule: settings.downloadSchedule,
        appVersion: app.getVersion(),
        homeDir,
        downloadsDir,
        archiveOutputDir: settings.archiveOutputDir ?? downloadsDir,
        tempDir: settings.tempDir ?? defaultTempDir(),
        themeSource: currentThemeSource(),
        networkPreferences: networkPreferencesForWindow(settings.networkPreferences ?? {}),
        downloadsAtOnce: settings.downloadsAtOnce ?? DOWNLOADS_AT_ONCE.default,
        maxConcurrentArchiveTasks:
          settings.maxConcurrentArchiveTasks ?? ARCHIVE_TASKS_AT_ONCE.default,
        maxConcurrentTasks: settings.maxConcurrentTasks ?? UNIFIED_TASKS_AT_ONCE.default,
        speedLimit: settings.speedLimit,
        slowMode: settings.slowMode ?? false,
        slowModeSpeed: settings.slowModeSpeed ?? DEFAULT_SLOW_MODE_SPEED,
        speedUnit: settings.speedUnit ?? 'bytes',
        destinationDir: destinationExists ? effectiveDir : undefined,
        defaultDestinationDir: settings.defaultDestinationDir,
        defaultCompressionLevel: settings.defaultCompressionLevel ?? 6,
        keepArchiveAfterExtract: settings.keepArchiveAfterExtract ?? true,
        verifyArchiveBeforeExtract: settings.verifyArchiveBeforeExtract ?? false,
        autoExtractDownloads: settings.autoExtractDownloads ?? false,
        archiveExistingMode: settings.archiveExistingMode ?? 'fail',
        archiveKeepFreeBytes: settings.archiveKeepFreeBytes ?? DEFAULT_ARCHIVE_KEEP_FREE,
        notificationsEnabled: settings.notificationsEnabled ?? true,
        ...(!canSealPasswords() && { noKeychain: true })
      } satisfies InitialState
    } catch (error) {
      logger.error('app', 'Failed to read initial state', error)
      event.returnValue = {
        appVersion: app.getVersion(),
        homeDir: '',
        downloadsDir: '',
        archiveOutputDir: '',
        tempDir: '',
        themeSource: currentThemeSource(),
        networkPreferences: {},
        downloadsAtOnce: DOWNLOADS_AT_ONCE.default,
        maxConcurrentArchiveTasks: ARCHIVE_TASKS_AT_ONCE.default,
        maxConcurrentTasks: UNIFIED_TASKS_AT_ONCE.default,
        slowMode: false,
        slowModeSpeed: DEFAULT_SLOW_MODE_SPEED,
        speedUnit: 'bytes',
        defaultCompressionLevel: 6,
        keepArchiveAfterExtract: true,
        verifyArchiveBeforeExtract: false,
        autoExtractDownloads: false,
        archiveExistingMode: 'fail',
        archiveKeepFreeBytes: DEFAULT_ARCHIVE_KEEP_FREE,
        notificationsEnabled: true
      } satisfies InitialState
    }
  })

  handle('openNetworkSettings', async () => {
    await openNetworkSettings()
  })

  handle('probeUrl', async (_event, url) => {
    if (typeof url !== 'string' || url.length === 0 || url.length > 8192) {
      throw new Error('That link is not valid')
    }
    return probeUrl(url)
  })
  onMagnetCheckStatus((status) => {
    const window = getWindow()
    if (window && !window.isDestroyed())
      window.webContents.send(IpcChannels.magnetCheckStatus, status)
  })

  handle('chooseDestinationFolder', async (_event, defaultPath) => {
    const window = getWindow()
    if (!window) return null
    const safeDefault =
      typeof defaultPath === 'string' && !defaultPath.includes('\0') ? defaultPath : undefined
    const result = await dialog.showOpenDialog(window, {
      defaultPath: safeDefault,
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  handle('chooseDownloadFile', async () => {
    const window = getWindow()
    if (!window) return null
    const result = await dialog.showOpenDialog(window, {
      properties: ['openFile'],
      filters: [
        { name: 'Torrent or NZB', extensions: ['torrent', 'nzb'] },
        { name: 'Torrent', extensions: ['torrent'] },
        { name: 'NZB', extensions: ['nzb'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  handle('chooseArchiveFile', async () => {
    const window = getWindow()
    if (!window) return null
    const result = await dialog.showOpenDialog(window, {
      properties: ['openFile'],
      filters: [
        {
          name: 'Archives',
          extensions: [
            'zip',
            '7z',
            'rar',
            'tar',
            'gz',
            'tgz',
            'bz2',
            'tbz2',
            'xz',
            'txz',
            'zst',
            'tzst',
            'z01',
            '001'
          ]
        },
        { name: 'All Files', extensions: ['*'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  handle('choosePackSources', async (_event, mode) => {
    const window = getWindow()
    if (!window) return []
    const result = await dialog.showOpenDialog(window, {
      properties:
        mode === 'folder' ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections']
    })
    if (result.canceled) return []
    return result.filePaths
  })

  handle('chooseSaveArchivePath', async (_event, defaultPath) => {
    const window = getWindow()
    if (!window) return null
    const result = await dialog.showSaveDialog(window, {
      defaultPath: defaultPath || 'archive.zip',
      filters: [{ name: 'ZIP Archive', extensions: ['zip'] }]
    })
    if (result.canceled || !result.filePath) return null
    return result.filePath
  })

  handle('pendingLinks', async () => pendingLinks())
  handle('resumeFromLink', async (_event, linkId, downloadId) => {
    const link = pendingLink(linkId)
    if (link?.probe?.kind !== 'http') throw new Error('That download is no longer waiting.')
    await manager.relink(downloadId, link.probe.finalUrl, {
      probe: link.probe,
      browser: link.browser
    })
    releaseLink(linkId)
  })
  handle('dismissLink', async (_event, id) => releaseLink(id))

  handle('readClipboardText', async () => clipboard.readText())
  handle('revealDownload', async (_event, id) => manager.reveal(id))
  handle('openDownload', async (_event, id) => manager.open(id))

  handle('revealPath', async (_event, targetPath) => {
    if (typeof targetPath !== 'string' || !isAbsolute(targetPath)) return false
    if (!(await pathExists(targetPath).catch(() => false))) return false
    shell.showItemInFolder(targetPath)
    return true
  })

  handle('openPath', async (_event, targetPath) => {
    if (typeof targetPath !== 'string' || !isAbsolute(targetPath)) return false
    if (!(await pathExists(targetPath).catch(() => false))) return false
    return (await shell.openPath(targetPath)) === ''
  })

  handle('startDownload', async (_event, request, linkId) => {
    const browser = linkId === undefined ? undefined : pendingLink(linkId)?.browser
    const id = await manager.start(
      browser && request.kind === 'http' ? { ...request, browser } : request
    )
    if (linkId !== undefined) releaseLink(linkId)
    return id
  })

  handle('listDownloads', async () => manager.listDownloads())
  handle('listHistory', async () => listHistory())
  handle('clearHistory', async () => manager.clearHistory())
  handle('networkUsage', async () => manager.limits.usedByPeriod())
  handle('resetNetworkUsage', async (_event, id) => manager.resetNetworkUsage(id))
  handle('freeSpace', async (_event, dir) => freeSpace(dir))

  handle('torrentFiles', async (_event, id) => manager.torrentFiles(id))
  handle('chooseTorrentFiles', async (_event, id, selected) =>
    manager.chooseTorrentFiles(id, selected)
  )
  handle('torrentTrackers', async (_event, id) => manager.torrentTrackers(id))
  handle('addTorrentTrackers', async (_event, id, trackers) => {
    if (!Array.isArray(trackers) || trackers.some((t) => typeof t !== 'string')) {
      throw new Error("That doesn't look like a tracker link")
    }
    return manager.addTorrentTrackers(id, trackers)
  })

  handle('pauseDownload', async (_event, id) => {
    await manager.pause(id)
  })
  handle('resumeDownload', async (_event, id) => {
    manager.resume(id)
  })
  handle('startNext', async (_event, id) => manager.startNext(id))
  handle('moveInQueue', async (_event, id, by) => manager.moveInQueue(id, by))
  handle('relinkDownload', async (_event, id, url, options) =>
    manager.relink(id, url, options?.force === true ? { force: true } : undefined)
  )
  handle('setDownloadNetwork', async (_event, id, networkId, enabled) => {
    await manager.setNetworkEnabled(id, networkId, enabled)
  })
  handle('cancelDownload', async (_event, id) => manager.cancel(id))
  handle('removeDownload', async (_event, id, options) =>
    manager.remove(id, options?.trashFile === true)
  )

  handle('usenetServer', async () => {
    const server = await loadUsenetServer()
    return server && viewOf(server)
  })
  handle('saveUsenetServer', async (_event, input) => {
    const server = await saveUsenetServer(input)
    manager.usenetSwitched(server.enabled)
    return server
  })
  handle('saveUsenetBackup', async (_event, input) => saveUsenetBackup(input))
  handle('testUsenetServer', async (_event, input, backup) => {
    const server = await serverFromInput(input, backup === true)
    const preferences = (await loadSettings()).networkPreferences ?? {}
    return testUsenetServer(server, await networks.refresh(), preferences)
  })

  // Archive & Unified Task Channels
  handle('detectArchive', async (_event, filePath) =>
    taskManager.detectArchive(requirePathString(filePath, 'archive'))
  )
  handle('inspectArchive', async (_event, archivePath, options) =>
    taskManager.inspectArchive(requirePathString(archivePath, 'archive'), options)
  )
  handle('extractArchive', async (_event, options) => {
    requirePathString(options?.archivePath, 'archive')
    requirePathString(options?.outputDir, 'destination')
    return taskManager.enqueueExtract(options)
  })
  handle('createArchive', async (_event, options) => {
    requirePathString(options?.outputPath, 'output archive')
    if (!Array.isArray(options?.sourcePaths) || options.sourcePaths.length === 0) {
      throw new Error('Select at least one source file or folder')
    }
    return taskManager.enqueueCreate(options)
  })
  handle('testArchive', async (_event, options) => {
    requirePathString(options?.archivePath, 'archive')
    return taskManager.enqueueTest(options)
  })
  handle('restoreArchive', async (_event, archivePath, outputDir) =>
    taskManager.restoreArchive(
      requirePathString(archivePath, 'archive'),
      requirePathString(outputDir, 'destination')
    )
  )

  handle('listTasks', async () => taskManager.listTasks())
  handle('listTaskHistory', async () => taskManager.listTaskHistory())
  handle('clearTaskHistory', async () => taskManager.clearTaskHistory())
  handle('pauseTask', async (_event, taskId) => taskManager.pauseTask(taskId))
  handle('resumeTask', async (_event, taskId, password) => taskManager.resumeTask(taskId, password))
  handle('cancelTask', async (_event, taskId) => taskManager.cancelTask(taskId))
  handle('retryTask', async (_event, taskId, password) => taskManager.retryTask(taskId, password))
  handle('setTaskPriority', async (_event, taskId, priority) => {
    if (priority !== 1 && priority !== 2 && priority !== 3) {
      throw new Error('Invalid task priority')
    }
    return taskManager.setTaskPriority(taskId, priority)
  })
  handle('removeTask', async (_event, taskId, options) => taskManager.removeTask(taskId, options))

  handle('storageOverview', async () => getStorageOverview())
  handle('cleanupTempStorage', async () => {
    const activeIds = new Set(taskManager.listTasks().map((t) => t.id))
    return cleanupOrphanedTempWorkspaces(activeIds)
  })
  handle('recentLogs', async (_event, limit) => getRecentLogs(limit))

  return { manager, taskManager, networks }
}
