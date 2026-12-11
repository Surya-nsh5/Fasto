import { randomUUID } from 'node:crypto'
import { mkdir, rm, stat } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import type { BrowserWindow } from 'electron'
import { IpcChannels } from '../../shared/ipc-channels'
import { describeError } from '../../shared/errors'
import {
  ARCHIVE_TASKS_AT_ONCE,
  DEFAULT_ARCHIVE_KEEP_FREE,
  UNIFIED_TASKS_AT_ONCE,
  type AppSettings,
  type ArchiveCompletedEntry,
  type ArchiveCreateOptions,
  type ArchiveCreateTask,
  type ArchiveDetectResult,
  type ArchiveExtractOptions,
  type ArchiveExtractTask,
  type ArchiveExtractionCheckpoint,
  type ArchiveInspection,
  type ArchiveRestoreResult,
  type ArchiveTestOptions,
  type ArchiveTestTask,
  type DownloadState,
  type DownloadTask,
  type FastoTask,
  type FinishedDownload,
  type TaskPriority,
  type TaskStatus
} from '../../shared/types'
import {
  ArchiveEngine,
  ArchiveNativeError,
  type NativeOperationHandle
} from '../archive/archiveEngine'
import type { DownloadManager } from '../download/downloadManager'
import { readJson, updateJson } from '../jsonFile'
import { logger } from '../logger'
import { showNotification } from '../notifications'
import { loadSettings } from '../settings'
import {
  checkDiskSpace,
  cleanupOrphanedTempWorkspaces,
  invalidateStorageCache,
  resolveStorageDirs,
  taskDbDir,
  validateDestinationPath
} from '../storage/storageManager'

const MAX_TASK_HISTORY = 500

type ArchiveTask = ArchiveExtractTask | ArchiveCreateTask | ArchiveTestTask

interface StoredArchiveTasks {
  tasks: ArchiveTask[]
}

interface StoredTaskHistory {
  items: FastoTask[]
}

function archiveTasksPath(): string {
  return join(taskDbDir(), 'archive-tasks.json')
}

function taskHistoryPath(): string {
  return join(taskDbDir(), 'tasks-history.json')
}

function extractionCheckpointsDir(): string {
  return join(taskDbDir(), 'checkpoints')
}

function checkpointFilePath(taskId: string): string {
  return join(extractionCheckpointsDir(), `${taskId}.json`)
}

function isInsideOutputDir(outputDir: string, entryRelPath: string): boolean {
  const base = resolve(outputDir)
  const target = resolve(base, entryRelPath)
  const normBase = process.platform === 'win32' ? base.toLowerCase() : base
  const normTarget = process.platform === 'win32' ? target.toLowerCase() : target
  return (
    normTarget === normBase ||
    normTarget.startsWith(`${normBase}\\`) ||
    normTarget.startsWith(`${normBase}/`)
  )
}

function mapDownloadStatus(status: DownloadState['status']): TaskStatus {
  switch (status) {
    case 'queued':
      return 'queued'
    case 'downloading':
      return 'running'
    case 'paused':
      return 'paused'
    case 'completed':
      return 'completed'
    case 'error':
      return 'failed'
    case 'cancelled':
      return 'cancelled'
  }
}

export function defaultExtractDirFor(archivePath: string, configuredBase?: string): string {
  const fileName = basename(archivePath)
  let stem = fileName
  for (const ext of [
    '.tar.gz',
    '.tar.bz2',
    '.tar.xz',
    '.tar.zst',
    '.tgz',
    '.tbz2',
    '.txz',
    '.tzst',
    '.zip',
    '.7z',
    '.rar',
    '.tar'
  ]) {
    if (stem.toLowerCase().endsWith(ext) && stem.length > ext.length) {
      stem = stem.slice(0, -ext.length)
      break
    }
  }
  if (stem === fileName) stem = `${fileName}-extracted`
  const base = configuredBase && configuredBase.trim() ? configuredBase : dirname(archivePath)
  return join(base, stem)
}

export class TaskManager {
  private readonly getWindow: () => BrowserWindow | null
  private readonly downloadManager: DownloadManager
  private readonly archiveEngine: ArchiveEngine

  private readonly archiveTasks = new Map<string, ArchiveTask>()
  private readonly archivePasswords = new Map<string, string>()
  private readonly activeHandles = new Map<string, NativeOperationHandle>()
  private readonly runningArchiveIds = new Set<string>()
  private readonly pausedByUser = new Set<string>()
  private readonly cancelledByUser = new Set<string>()
  private readonly downloadTasks = new Map<string, DownloadTask>()
  private readonly downloadDetected = new Map<string, ArchiveDetectResult>()
  private readonly downloadExtractIds = new Map<string, string>()
  private readonly processedCompletionIds = new Set<string>()
  private history: FastoTask[] = []

  private maxConcurrentArchiveTasks = ARCHIVE_TASKS_AT_ONCE.default
  private maxConcurrentTasks = UNIFIED_TASKS_AT_ONCE.default
  private archiveKeepFreeBytes = DEFAULT_ARCHIVE_KEEP_FREE
  private autoExtractDownloads = false
  private keepArchiveAfterExtract = true
  private verifyArchiveBeforeExtract = false
  private defaultCompressionLevel = 6
  private archiveExistingMode: 'fail' | 'replace' | 'skip' | 'rename' = 'fail'
  private archiveOutputDir: string | undefined

  private persistChain: Promise<void> = Promise.resolve()

  onActiveChange?: () => void

  constructor(
    getWindow: () => BrowserWindow | null,
    downloadManager: DownloadManager,
    archiveEngine: ArchiveEngine
  ) {
    this.getWindow = getWindow
    this.downloadManager = downloadManager
    this.archiveEngine = archiveEngine
  }

  async init(): Promise<void> {
    const settings = await loadSettings()
    this.applySettings(settings)

    const savedHistory = await readJson(taskHistoryPath())
    if (savedHistory && Array.isArray((savedHistory as StoredTaskHistory).items)) {
      this.history = (savedHistory as StoredTaskHistory).items.slice(0, MAX_TASK_HISTORY)
    }

    const savedArchive = await readJson(archiveTasksPath())
    if (savedArchive && Array.isArray((savedArchive as StoredArchiveTasks).tasks)) {
      for (const task of (savedArchive as StoredArchiveTasks).tasks) {
        if (task.status === 'running' || task.status === 'preparing') {
          if (task.kind === 'archive-extract') {
            task.status = 'paused'
            task.timestamps.pausedAt = Date.now()
          } else {
            task.status = 'failed'
            task.error = {
              code: 'interrupted',
              message: 'Operation was interrupted by application restart. Retry to continue.',
              recoverable: true
            }
          }
        }
        this.archiveTasks.set(task.id, task)
      }
    }

    // Sync initial download snapshots from DownloadManager
    for (const snap of this.downloadManager.listSnapshots()) {
      this.onDownloadState(snap.state as DownloadState)
    }
    for (const finished of await this.downloadManager.listFinishedHistory()) {
      if (!this.history.some((t) => t.id === finished.id)) {
        this.recordHistory(this.finishedDownloadToTask(finished))
      }
    }

    const activeIds = new Set<string>([...this.archiveTasks.keys(), ...this.downloadTasks.keys()])
    await cleanupOrphanedTempWorkspaces(activeIds)
    await this.persistArchiveTasks()
    this.pumpArchiveQueue()
  }

  applySettings(settings: AppSettings): void {
    this.maxConcurrentArchiveTasks =
      settings.maxConcurrentArchiveTasks ?? ARCHIVE_TASKS_AT_ONCE.default
    this.maxConcurrentTasks = settings.maxConcurrentTasks ?? UNIFIED_TASKS_AT_ONCE.default
    this.archiveKeepFreeBytes = settings.archiveKeepFreeBytes ?? DEFAULT_ARCHIVE_KEEP_FREE
    this.autoExtractDownloads = settings.autoExtractDownloads ?? false
    this.keepArchiveAfterExtract = settings.keepArchiveAfterExtract ?? true
    this.verifyArchiveBeforeExtract = settings.verifyArchiveBeforeExtract ?? false
    this.defaultCompressionLevel = settings.defaultCompressionLevel ?? 6
    this.archiveExistingMode = settings.archiveExistingMode ?? 'fail'
    this.archiveOutputDir = settings.archiveOutputDir
    this.pumpArchiveQueue()
  }

  detectArchive(filePath: string): ArchiveDetectResult {
    return this.archiveEngine.detectArchive(filePath)
  }

  async inspectArchive(
    archivePath: string,
    options?: {
      password?: string
      outputDir?: string
      keepArchive?: boolean
      keepFreeBytes?: number
    }
  ): Promise<ArchiveInspection> {
    return this.archiveEngine.inspectArchive(archivePath, {
      ...options,
      keepFreeBytes: options?.keepFreeBytes ?? this.archiveKeepFreeBytes
    })
  }

  async restoreArchive(archivePath: string, outputDir?: string): Promise<ArchiveRestoreResult> {
    const res = await this.archiveEngine.restoreArchive(archivePath, outputDir)
    logger.info('archive', `Restored archive ${archivePath} (${res.entriesRestored} entries)`)
    return res
  }

  onDownloadState(state: DownloadState): void {
    if (state.status === 'cancelled') {
      const existing = this.downloadTasks.get(state.id)
      if (existing) {
        existing.status = 'cancelled'
        existing.timestamps.completedAt = Date.now()
        this.downloadTasks.delete(state.id)
        this.recordHistory(existing)
        this.pushTask(existing)
      }
      return
    }

    const detected = this.downloadDetected.get(state.id) ?? state.detectedArchive
    const extractTaskId = this.downloadExtractIds.get(state.id) ?? state.extractTaskId
    const total = state.totalBytes > 0 ? state.totalBytes : null
    const percent =
      total !== null && total > 0
        ? Math.min(100, Math.round((state.bytesDownloaded / total) * 1000) / 10)
        : null

    const task: DownloadTask = {
      id: state.id,
      kind: 'download',
      downloadId: state.id,
      downloadKind: state.kind,
      url: state.url,
      title: state.fileName,
      status: mapDownloadStatus(state.status),
      priority: this.downloadTasks.get(state.id)?.priority ?? 2,
      progress: {
        processedBytes: state.bytesDownloaded,
        totalBytes: total,
        percent,
        speedBytesPerSec: state.speedBytesPerSec,
        etaSeconds: state.timeLeftSeconds ?? null
      },
      timestamps: {
        createdAt: state.startedAt,
        queuedAt: state.queuedAt,
        startedAt: state.startedAt,
        pausedAt: state.pausedAt,
        completedAt: state.completedAt
      },
      destinationPath: state.destinationPath,
      autoExtract: state.autoExtract,
      detectedArchive: detected,
      childTaskId: extractTaskId,
      ...(state.error
        ? {
            error: {
              code: 'download_error',
              message: describeError(state.error),
              recoverable: state.resumable !== false
            }
          }
        : {})
    }

    if (state.status === 'completed') {
      this.downloadTasks.delete(state.id)
      this.recordHistory(task)
      this.pushTask(task)
      if (!this.processedCompletionIds.has(state.id)) {
        this.processedCompletionIds.add(state.id)
        void this.handleCompletedDownload(state)
      }
    } else {
      this.downloadTasks.set(state.id, task)
      this.pushTask(task)
    }
    this.pumpArchiveQueue()
  }

  private finishedDownloadToTask(dl: FinishedDownload): DownloadTask {
    return {
      id: dl.id,
      kind: 'download',
      downloadId: dl.id,
      downloadKind: dl.kind,
      url: dl.url,
      title: dl.fileName,
      status: 'completed',
      priority: 2,
      progress: {
        processedBytes: dl.bytesDownloaded,
        totalBytes: dl.totalBytes > 0 ? dl.totalBytes : dl.bytesDownloaded,
        percent: 100,
        speedBytesPerSec: dl.speedBytesPerSec,
        etaSeconds: 0
      },
      timestamps: {
        createdAt: dl.startedAt,
        startedAt: dl.startedAt,
        completedAt: dl.completedAt
      },
      destinationPath: dl.destinationPath,
      detectedArchive: dl.detectedArchive,
      childTaskId: dl.extractTaskId
    }
  }

  private async handleCompletedDownload(state: DownloadState): Promise<void> {
    try {
      // Never inspect or extract incomplete staging files
      const lower = state.destinationPath.toLowerCase()
      if (lower.endsWith('.fasto-dl')) return
      const st = await stat(state.destinationPath).catch(() => null)
      if (!st || !st.isFile()) return

      const detected = this.archiveEngine.detectArchive(state.destinationPath)
      if (!detected.isArchive) return

      this.downloadDetected.set(state.id, detected)
      await this.downloadManager.attachArchiveMetadata(state.id, detected)

      const taskInHistory = this.history.find((h) => h.id === state.id)
      if (taskInHistory && taskInHistory.kind === 'download') {
        taskInHistory.detectedArchive = detected
        this.pushHistoryChanged()
        await this.persistHistory()
      }

      const shouldAutoExtract =
        state.autoExtract?.enabled ?? (this.autoExtractDownloads && detected.strictArchive)
      if (!shouldAutoExtract) return

      const outputDir =
        state.autoExtract?.outputDir ||
        defaultExtractDirFor(state.destinationPath, this.archiveOutputDir)
      const extractId = await this.enqueueExtract({
        archivePath: detected.primaryPath || state.destinationPath,
        outputDir,
        password: state.autoExtract?.password,
        keepArchive: state.autoExtract?.keepArchive ?? this.keepArchiveAfterExtract,
        verifyFirst: state.autoExtract?.verifyFirst ?? this.verifyArchiveBeforeExtract,
        existingMode: state.autoExtract?.existingMode ?? this.archiveExistingMode,
        sourceDownloadId: state.id,
        priority: 2
      })
      this.downloadExtractIds.set(state.id, extractId)
      await this.downloadManager.attachArchiveMetadata(state.id, detected, extractId)
      if (taskInHistory && taskInHistory.kind === 'download') {
        taskInHistory.childTaskId = extractId
        this.pushHistoryChanged()
        await this.persistHistory()
      }
      logger.info(
        'integration',
        `Auto-queued extraction task ${extractId} for downloaded archive ${state.fileName}`
      )
    } catch (err) {
      logger.warn('integration', `Archive detection failed for ${state.destinationPath}`, err)
    }
  }

  async enqueueExtract(options: ArchiveExtractOptions): Promise<string> {
    if (!options.archivePath || !options.archivePath.trim()) {
      throw new Error('Archive path is required.')
    }
    const lower = options.archivePath.toLowerCase()
    if (lower.endsWith('.fasto-dl')) {
      throw new Error('Cannot extract an incomplete download file.')
    }
    if (options.sourceDownloadId) {
      const dl = this.downloadTasks.get(options.sourceDownloadId)
      if (dl && dl.status !== 'completed') {
        throw new Error('Download must finish completely before extraction can start.')
      }
    }

    const dirs = await resolveStorageDirs()
    const outputDir =
      options.outputDir && options.outputDir.trim()
        ? options.outputDir
        : defaultExtractDirFor(options.archivePath, dirs.archiveOutputDir)

    const valid = await validateDestinationPath(outputDir)
    if (!valid.valid) throw new Error(valid.error || 'Invalid extraction destination.')

    const sourceStat = await stat(options.archivePath).catch(() => null)
    if (!sourceStat || !sourceStat.isFile()) {
      throw new Error('Source archive file does not exist.')
    }

    const id = randomUUID()
    const now = Date.now()
    if (options.password) this.archivePasswords.set(id, options.password)

    const task: ArchiveExtractTask = {
      id,
      kind: 'archive-extract',
      title: `Extract ${basename(options.archivePath)}`,
      status: 'queued',
      priority: options.priority ?? 2,
      progress: { processedBytes: 0, totalBytes: null, percent: 0 },
      timestamps: { createdAt: now, queuedAt: now },
      destinationPath: valid.resolved,
      archivePath: options.archivePath,
      outputDir: valid.resolved,
      keepArchive: options.keepArchive ?? this.keepArchiveAfterExtract,
      verifyFirst: options.verifyFirst ?? this.verifyArchiveBeforeExtract,
      existingMode: options.existingMode ?? this.archiveExistingMode,
      selectedPaths: options.selectedPaths,
      hasPassword: Boolean(options.password),
      sourceDownloadId: options.sourceDownloadId,
      parentTaskId: options.sourceDownloadId,
      sourceArchiveSizeBytes: sourceStat.size,
      sourceArchiveMtimeMs: Math.round(sourceStat.mtimeMs),
      checkpointPath: checkpointFilePath(id)
    }

    await this.writeExtractionCheckpoint(task, [])
    this.archiveTasks.set(id, task)
    this.pushTask(task)
    await this.persistArchiveTasks()
    this.pumpArchiveQueue()
    return id
  }

  async enqueueCreate(options: ArchiveCreateOptions): Promise<string> {
    if (!options.sourcePaths || options.sourcePaths.length === 0) {
      throw new Error('Select at least one file or folder to compress.')
    }
    const valid = await validateDestinationPath(dirname(options.outputPath))
    if (!valid.valid) throw new Error(valid.error || 'Invalid archive destination folder.')

    const id = randomUUID()
    const now = Date.now()
    const task: ArchiveCreateTask = {
      id,
      kind: 'archive-create',
      title: `Create ${basename(options.outputPath)}`,
      status: 'queued',
      priority: options.priority ?? 2,
      progress: { processedBytes: 0, totalBytes: null, percent: 0 },
      timestamps: { createdAt: now, queuedAt: now },
      destinationPath: options.outputPath,
      sourcePaths: options.sourcePaths,
      outputPath: options.outputPath,
      compressionLevel: options.compressionLevel ?? this.defaultCompressionLevel
    }

    this.archiveTasks.set(id, task)
    this.pushTask(task)
    await this.persistArchiveTasks()
    this.pumpArchiveQueue()
    return id
  }

  async enqueueTest(options: ArchiveTestOptions): Promise<string> {
    const id = randomUUID()
    const now = Date.now()
    if (options.password) this.archivePasswords.set(id, options.password)
    const task: ArchiveTestTask = {
      id,
      kind: 'archive-test',
      title: `Verify ${basename(options.archivePath)}`,
      status: 'queued',
      priority: options.priority ?? 2,
      progress: { processedBytes: 0, totalBytes: null, percent: 0 },
      timestamps: { createdAt: now, queuedAt: now },
      archivePath: options.archivePath
    }
    this.archiveTasks.set(id, task)
    this.pushTask(task)
    await this.persistArchiveTasks()
    this.pumpArchiveQueue()
    return id
  }

  private activeRunningCount(): number {
    return this.downloadManager.activeDownloadCount() + this.runningArchiveIds.size
  }

  private pumpArchiveQueue(): void {
    const queued = [...this.archiveTasks.values()]
      .filter((t) => t.status === 'queued')
      .sort((a, b) => {
        if (b.priority !== a.priority) return b.priority - a.priority
        return (
          (a.timestamps.queuedAt ?? a.timestamps.createdAt) -
          (b.timestamps.queuedAt ?? b.timestamps.createdAt)
        )
      })

    for (const task of queued) {
      if (this.runningArchiveIds.size >= this.maxConcurrentArchiveTasks) break
      if (this.activeRunningCount() >= this.maxConcurrentTasks) break
      void this.runArchiveTask(task)
    }
  }

  private async runArchiveTask(task: ArchiveTask): Promise<void> {
    if (this.runningArchiveIds.has(task.id)) return
    this.runningArchiveIds.add(task.id)
    this.pausedByUser.delete(task.id)
    this.cancelledByUser.delete(task.id)
    this.onActiveChange?.()

    task.status = 'preparing'
    task.error = undefined
    task.timestamps.startedAt = task.timestamps.startedAt ?? Date.now()
    this.pushTask(task)

    try {
      if (task.kind === 'archive-extract') {
        await this.executeExtract(task)
      } else if (task.kind === 'archive-create') {
        await this.executeCreate(task)
      } else {
        await this.executeTest(task)
      }
    } finally {
      this.activeHandles.delete(task.id)
      this.runningArchiveIds.delete(task.id)
      this.onActiveChange?.()
      invalidateStorageCache()
      await this.persistArchiveTasks()
      this.pumpArchiveQueue()
    }
  }

  private async executeExtract(task: ArchiveExtractTask): Promise<void> {
    const password = this.archivePasswords.get(task.id)
    try {
      const spaceCheck = await checkDiskSpace(task.outputDir, 0, this.archiveKeepFreeBytes)
      if (!spaceCheck.ok) {
        throw new ArchiveNativeError('no_space', spaceCheck.reason || 'Insufficient disk space.')
      }

      task.status = 'running'
      this.pushTask(task)
      let lastPush = 0
      const started = Date.now()

      const res = await this.archiveEngine.extractArchive(
        {
          archivePath: task.archivePath,
          outputDir: task.outputDir,
          password,
          keepArchive: task.keepArchive,
          verifyFirst: task.verifyFirst,
          existingMode: task.existingMode,
          selectedPaths: task.selectedPaths,
          keepFreeBytes: this.archiveKeepFreeBytes
        },
        (snap) => {
          const elapsed = Math.max(0.25, (Date.now() - started) / 1000)
          const speed = Math.round(snap.processedBytes / elapsed)
          const percent =
            snap.totalBytes > 0
              ? Math.min(100, Math.round((snap.processedBytes / snap.totalBytes) * 1000) / 10)
              : null
          task.progress = {
            processedBytes: snap.processedBytes,
            totalBytes: snap.totalBytes > 0 ? snap.totalBytes : null,
            percent,
            speedBytesPerSec: speed,
            currentItem: snap.stageCode === 1 ? 'Verifying integrity' : 'Extracting files',
            etaSeconds:
              speed > 0 && snap.totalBytes > snap.processedBytes
                ? Math.ceil((snap.totalBytes - snap.processedBytes) / speed)
                : null
          }
          const now = Date.now()
          if (now - lastPush >= 150) {
            lastPush = now
            this.pushTask(task)
          }
        },
        (handle) => {
          this.activeHandles.set(task.id, handle)
        }
      )

      if (res.status === 'paused' || this.pausedByUser.has(task.id)) {
        const pausedPercent =
          res.totalBytes > 0
            ? Math.min(100, Math.round((res.processedBytes / res.totalBytes) * 1000) / 10)
            : task.progress.percent
        task.status = 'paused'
        task.format = res.format
        task.entryCount = res.entryCount
        task.timestamps.pausedAt = Date.now()
        task.progress = {
          processedBytes: res.processedBytes,
          totalBytes: res.totalBytes > 0 ? res.totalBytes : task.progress.totalBytes,
          percent: pausedPercent,
          speedBytesPerSec: 0,
          currentItem: 'Paused at checkpoint',
          etaSeconds: null
        }
        const newlyCompleted = res.completedEntries ?? []
        const cp = await this.writeExtractionCheckpoint(task, newlyCompleted)
        task.completedEntryCount = cp.completedEntries.length
        task.lastCheckpointAt = cp.lastCheckpointAt
        task.lastCompletedEntry = cp.lastCompletedEntry
        task.checkpointPath = checkpointFilePath(task.id)
        this.pushTask(task)
        return
      }
      if (this.cancelledByUser.has(task.id)) {
        await this.finishCancelled(task)
        return
      }

      task.status = 'completed'
      task.format = res.format
      task.entryCount = res.entryCount
      task.completedEntryCount = res.entryCount
      task.warning = res.warning
      task.damagedCount = res.damagedCount
      task.timestamps.completedAt = Date.now()
      task.progress = {
        processedBytes: res.totalBytes,
        totalBytes: res.totalBytes,
        percent: 100,
        speedBytesPerSec: 0,
        etaSeconds: 0
      }

      await this.deleteExtractionCheckpoint(task.id)
      this.archiveTasks.delete(task.id)
      this.archivePasswords.delete(task.id)
      this.recordHistory(task)
      this.pushTask(task)

      logger.info('archive', `Extracted ${task.archivePath} to ${res.outputDir}`)
      showNotification({
        title: 'Archive extracted',
        body: `${basename(task.archivePath)} extracted to ${res.outputDir}`
      })
    } catch (err) {
      if (this.pausedByUser.has(task.id)) {
        task.status = 'paused'
        task.timestamps.pausedAt = Date.now()
        await this.writeExtractionCheckpoint(task, [])
        this.pushTask(task)
        return
      }
      if (this.cancelledByUser.has(task.id)) {
        await this.finishCancelled(task)
        return
      }
      const code = err instanceof ArchiveNativeError ? err.code : 'extract_error'
      const existingPaths = err instanceof ArchiveNativeError ? err.existingPaths : undefined
      task.status = 'failed'
      task.error = {
        code,
        message: describeError(err),
        recoverable:
          code === 'password_needed' ||
          code === 'wrong_password' ||
          code === 'existing_files' ||
          code === 'no_space',
        existingPaths
      }
      await this.writeExtractionCheckpoint(task, [])
      this.pushTask(task)
      logger.error('archive', `Extraction failed for ${task.archivePath}`, err)
      showNotification({
        title: 'Extraction failed',
        body: `${basename(task.archivePath)}: ${task.error.message}`
      })
    }
  }

  private async executeCreate(task: ArchiveCreateTask): Promise<void> {
    try {
      task.status = 'running'
      this.pushTask(task)
      let lastPush = 0
      const started = Date.now()

      const res = await this.archiveEngine.createArchive(
        {
          sourcePaths: task.sourcePaths,
          outputPath: task.outputPath,
          compressionLevel: task.compressionLevel,
          keepFreeBytes: this.archiveKeepFreeBytes
        },
        (snap) => {
          const elapsed = Math.max(0.25, (Date.now() - started) / 1000)
          const speed = Math.round(snap.processedBytes / elapsed)
          const percent =
            snap.totalBytes > 0
              ? Math.min(100, Math.round((snap.processedBytes / snap.totalBytes) * 1000) / 10)
              : null
          task.progress = {
            processedBytes: snap.processedBytes,
            totalBytes: snap.totalBytes > 0 ? snap.totalBytes : null,
            percent,
            speedBytesPerSec: speed,
            currentItem: 'Compressing files'
          }
          const now = Date.now()
          if (now - lastPush >= 150) {
            lastPush = now
            this.pushTask(task)
          }
        },
        (handle) => {
          this.activeHandles.set(task.id, handle)
        }
      )

      if (this.cancelledByUser.has(task.id)) {
        this.finishCancelled(task)
        return
      }

      task.status = 'completed'
      task.filesCount = res.files
      task.foldersCount = res.folders
      task.archiveSizeBytes = res.archiveSizeBytes
      task.timestamps.completedAt = Date.now()
      task.progress = {
        processedBytes: res.inputBytes,
        totalBytes: res.inputBytes,
        percent: 100,
        speedBytesPerSec: 0,
        etaSeconds: 0
      }

      this.archiveTasks.delete(task.id)
      this.recordHistory(task)
      this.pushTask(task)

      logger.info('archive', `Created archive ${res.outputPath} (${res.files} files)`)
      showNotification({
        title: 'Archive created',
        body: `${basename(res.outputPath)} created (${res.files} files)`
      })
    } catch (err) {
      if (this.cancelledByUser.has(task.id)) {
        this.finishCancelled(task)
        return
      }
      const code = err instanceof ArchiveNativeError ? err.code : 'create_error'
      task.status = 'failed'
      task.error = {
        code,
        message: describeError(err),
        recoverable: code === 'no_space'
      }
      this.pushTask(task)
      logger.error('archive', `Archive creation failed for ${task.outputPath}`, err)
      showNotification({
        title: 'Archive creation failed',
        body: `${basename(task.outputPath)}: ${task.error.message}`
      })
    }
  }

  private async executeTest(task: ArchiveTestTask): Promise<void> {
    const password = this.archivePasswords.get(task.id)
    try {
      task.status = 'running'
      this.pushTask(task)
      let lastPush = 0

      const res = await this.archiveEngine.testArchive(
        { archivePath: task.archivePath, password },
        (snap) => {
          const percent =
            snap.totalBytes > 0
              ? Math.min(100, Math.round((snap.processedBytes / snap.totalBytes) * 1000) / 10)
              : null
          task.progress = {
            processedBytes: snap.processedBytes,
            totalBytes: snap.totalBytes > 0 ? snap.totalBytes : null,
            percent,
            currentItem: 'Verifying checksums'
          }
          const now = Date.now()
          if (now - lastPush >= 150) {
            lastPush = now
            this.pushTask(task)
          }
        },
        (handle) => {
          this.activeHandles.set(task.id, handle)
        }
      )

      if (this.cancelledByUser.has(task.id)) {
        this.finishCancelled(task)
        return
      }

      task.status = 'completed'
      task.format = res.format
      task.entryCount = res.entryCount
      task.sfvChecked = res.sfvChecked
      task.timestamps.completedAt = Date.now()
      task.progress = {
        processedBytes: res.verifiedBytes,
        totalBytes: res.verifiedBytes,
        percent: 100
      }

      this.archiveTasks.delete(task.id)
      this.archivePasswords.delete(task.id)
      this.recordHistory(task)
      this.pushTask(task)

      logger.info('archive', `Verified archive ${task.archivePath} (${res.entryCount} entries)`)
      showNotification({
        title: 'Archive verified',
        body: `${basename(task.archivePath)} passed integrity check (${res.entryCount} entries).`
      })
    } catch (err) {
      if (this.cancelledByUser.has(task.id)) {
        this.finishCancelled(task)
        return
      }
      const code = err instanceof ArchiveNativeError ? err.code : 'verify_error'
      task.status = 'failed'
      task.error = {
        code,
        message: describeError(err),
        recoverable: code === 'password_needed' || code === 'wrong_password'
      }
      this.pushTask(task)
      logger.error('archive', `Archive verification failed for ${task.archivePath}`, err)
    }
  }

  private async finishCancelled(task: ArchiveTask): Promise<void> {
    if (task.kind === 'archive-extract') {
      await this.archiveEngine.restoreArchive(task.archivePath, task.outputDir).catch(() => {})
      await this.deleteExtractionCheckpoint(task.id)
    }
    task.status = 'cancelled'
    task.timestamps.completedAt = Date.now()
    this.archiveTasks.delete(task.id)
    this.archivePasswords.delete(task.id)
    this.recordHistory(task)
    this.pushTask(task)
  }

  listTasks(): FastoTask[] {
    return [...this.downloadTasks.values(), ...this.archiveTasks.values()].sort(
      (a, b) => b.timestamps.createdAt - a.timestamps.createdAt
    )
  }

  listTaskHistory(): FastoTask[] {
    return [...this.history]
  }

  async clearTaskHistory(): Promise<void> {
    this.history = []
    await this.persistHistory()
    this.pushHistoryChanged()
  }

  async pauseTask(taskId: string): Promise<void> {
    if (this.downloadTasks.has(taskId)) {
      await this.downloadManager.pause(taskId)
      return
    }
    const task = this.archiveTasks.get(taskId)
    if (!task) return
    if (task.status === 'queued') {
      task.status = 'paused'
      task.timestamps.pausedAt = Date.now()
      this.pushTask(task)
      await this.persistArchiveTasks()
      return
    }
    if (task.status === 'running' || task.status === 'preparing') {
      this.pausedByUser.add(taskId)
      this.activeHandles.get(taskId)?.cancel()
    }
  }

  async resumeTask(taskId: string, password?: string): Promise<void> {
    if (this.downloadTasks.has(taskId)) {
      await this.downloadManager.resume(taskId)
      return
    }
    const task = this.archiveTasks.get(taskId)
    if (!task) return
    if (password !== undefined) {
      this.archivePasswords.set(taskId, password)
      if (task.kind === 'archive-extract') task.hasPassword = Boolean(password)
    }
    if (task.status === 'paused' || task.status === 'failed') {
      if (task.kind === 'archive-extract') {
        await this.validateExtractionBeforeResume(task)
      }
      task.status = 'queued'
      task.error = undefined
      task.timestamps.queuedAt = Date.now()
      this.pushTask(task)
      await this.persistArchiveTasks()
      this.pumpArchiveQueue()
    }
  }

  async retryTask(taskId: string, password?: string): Promise<void> {
    if (this.downloadTasks.has(taskId)) {
      await this.downloadManager.resume(taskId)
      return
    }
    await this.resumeTask(taskId, password)
  }

  async cancelTask(taskId: string): Promise<void> {
    if (this.downloadTasks.has(taskId)) {
      await this.downloadManager.cancel(taskId)
      return
    }
    const task = this.archiveTasks.get(taskId)
    if (!task) return
    if (task.status === 'running' || task.status === 'preparing') {
      this.cancelledByUser.add(taskId)
      this.activeHandles.get(taskId)?.cancel()
    } else {
      await this.finishCancelled(task)
      await this.persistArchiveTasks()
    }
  }

  async setTaskPriority(taskId: string, priority: TaskPriority): Promise<void> {
    const dl = this.downloadTasks.get(taskId)
    if (dl) {
      dl.priority = priority
      if (priority === 3 && dl.status === 'queued') {
        await this.downloadManager.startNext(taskId)
      }
      this.pushTask(dl)
      return
    }
    const arch = this.archiveTasks.get(taskId)
    if (arch) {
      arch.priority = priority
      this.pushTask(arch)
      await this.persistArchiveTasks()
      this.pumpArchiveQueue()
    }
  }

  async removeTask(taskId: string, options?: { trashFile?: boolean }): Promise<void> {
    if (this.downloadTasks.has(taskId) || (await this.downloadManager.hasHistoryItem(taskId))) {
      await this.downloadManager.remove(taskId, options?.trashFile === true)
    }
    if (this.archiveTasks.has(taskId)) {
      await this.cancelTask(taskId)
    }
    this.history = this.history.filter((h) => h.id !== taskId)
    await this.persistHistory()
    this.pushHistoryChanged()
  }

  async suspendAll(): Promise<void> {
    for (const id of this.runningArchiveIds) {
      this.pausedByUser.add(id)
      this.activeHandles.get(id)?.cancel()
    }
    await this.persistArchiveTasks()
    await this.persistHistory()
  }

  activeArchiveCount(): number {
    return this.runningArchiveIds.size
  }

  private recordHistory(task: FastoTask): void {
    this.history = [task, ...this.history.filter((h) => h.id !== task.id)].slice(
      0,
      MAX_TASK_HISTORY
    )
    void this.persistHistory()
    this.pushHistoryChanged()
  }

  private pushTask(task: FastoTask): void {
    const window = this.getWindow()
    if (window && !window.isDestroyed()) {
      window.webContents.send(IpcChannels.taskUpdated, task)
    }
  }

  private pushHistoryChanged(): void {
    const window = this.getWindow()
    if (window && !window.isDestroyed()) {
      window.webContents.send(IpcChannels.taskHistoryChanged)
    }
  }

  private async writeExtractionCheckpoint(
    task: ArchiveExtractTask,
    newlyCompleted: ArchiveCompletedEntry[]
  ): Promise<ArchiveExtractionCheckpoint> {
    await mkdir(extractionCheckpointsDir(), { recursive: true }).catch(() => {})
    const file = checkpointFilePath(task.id)
    const now = Date.now()
    let written!: ArchiveExtractionCheckpoint
    await updateJson(file, (raw) => {
      const prev = raw as ArchiveExtractionCheckpoint | undefined
      const merged = new Map<string, ArchiveCompletedEntry>()
      for (const entry of prev?.completedEntries ?? []) {
        merged.set(entry.path, entry)
      }
      for (const entry of newlyCompleted) {
        merged.set(entry.path, entry)
      }
      const completedEntries = [...merged.values()]
      const lastCompletedEntry =
        newlyCompleted.length > 0
          ? newlyCompleted[newlyCompleted.length - 1].path
          : prev?.lastCompletedEntry
      written = {
        jobId: task.id,
        archivePath: task.archivePath,
        outputDir: task.outputDir,
        format: task.format ?? prev?.format,
        archiveSizeBytes: task.sourceArchiveSizeBytes ?? prev?.archiveSizeBytes,
        archiveMtimeMs: task.sourceArchiveMtimeMs ?? prev?.archiveMtimeMs,
        keepArchive: task.keepArchive,
        verifyFirst: task.verifyFirst,
        existingMode: task.existingMode,
        selectedPaths: task.selectedPaths,
        status: task.status,
        processedBytes: task.progress.processedBytes,
        totalBytes: task.progress.totalBytes ?? prev?.totalBytes ?? 0,
        entryCount: task.entryCount ?? prev?.entryCount,
        completedEntries,
        lastCheckpointAt: now,
        lastCompletedEntry,
        error: task.error,
        createdAt: task.timestamps.createdAt,
        updatedAt: now
      }
      return written
    })
    return written
  }

  private async deleteExtractionCheckpoint(taskId: string): Promise<void> {
    await rm(checkpointFilePath(taskId), { force: true }).catch(() => {})
  }

  private async validateExtractionBeforeResume(task: ArchiveExtractTask): Promise<void> {
    const srcStat = await stat(task.archivePath).catch(() => null)
    if (!srcStat || !srcStat.isFile()) {
      task.status = 'failed'
      task.error = {
        code: 'not_found',
        message: `Source archive is missing: ${task.archivePath}`,
        recoverable: false
      }
      this.pushTask(task)
      await this.persistArchiveTasks()
      throw new Error(task.error.message)
    }

    const destValid = await validateDestinationPath(task.outputDir)
    if (!destValid.valid) {
      task.status = 'failed'
      task.error = {
        code: 'invalid_destination',
        message: destValid.error || 'Destination directory is not accessible.',
        recoverable: true
      }
      this.pushTask(task)
      await this.persistArchiveTasks()
      throw new Error(task.error.message)
    }

    const checkpoint = (await readJson(checkpointFilePath(task.id)).catch(() => null)) as
      ArchiveExtractionCheckpoint | undefined | null
    if (!checkpoint || checkpoint.completedEntries.length === 0) return

    let verified = 0
    let mismatches = 0
    for (const entry of checkpoint.completedEntries) {
      if (!isInsideOutputDir(task.outputDir, entry.path)) {
        mismatches += 1
        continue
      }
      const st = await stat(join(task.outputDir, entry.path)).catch(() => null)
      if (st && st.isFile() && st.size === entry.sizeBytes) {
        verified += 1
      } else {
        mismatches += 1
      }
    }
    logger.info(
      'archive',
      `Checkpoint check for ${basename(task.archivePath)}: ${verified}/${checkpoint.completedEntries.length} extracted files verified (${mismatches} missing or modified)`
    )
  }

  private persistArchiveTasks(): Promise<void> {
    const snapshot: ArchiveTask[] = [...this.archiveTasks.values()]
    this.persistChain = this.persistChain
      .then(() =>
        updateJson(archiveTasksPath(), () => ({ tasks: snapshot }) satisfies StoredArchiveTasks)
      )
      .catch((err) => logger.warn('tasks', 'Failed saving archive tasks state', err))
    return this.persistChain
  }

  private persistHistory(): Promise<void> {
    const snapshot = [...this.history]
    this.persistChain = this.persistChain
      .then(() =>
        updateJson(taskHistoryPath(), () => ({ items: snapshot }) satisfies StoredTaskHistory)
      )
      .catch((err) => logger.warn('tasks', 'Failed saving task history', err))
    return this.persistChain
  }
}
