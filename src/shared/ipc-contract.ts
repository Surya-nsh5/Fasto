import type {
  AppSettings,
  ArchiveCreateOptions,
  ArchiveDetectResult,
  ArchiveExtractOptions,
  ArchiveInspection,
  ArchiveRestoreResult,
  ArchiveTestOptions,
  DownloadUpdate,
  FastoTask,
  FinishedDownload,
  LogEntry,
  NetworkInterfaceInfo,
  PendingLink,
  ProbeResult,
  StartDownloadRequest,
  StorageOverview,
  TaskPriority,
  TorrentFileEntry,
  TorrentTrackersResult,
  UsenetServer,
  UsenetServerInput
} from './types'

export interface IpcContract {
  listInterfaces: { args: []; result: NetworkInterfaceInfo[] }
  deviceBindingSupported: { args: []; result: boolean }
  openNetworkSettings: { args: []; result: void }
  updateSettings: { args: [patch: AppSettings]; result: void }
  probeUrl: { args: [url: string]; result: ProbeResult }
  chooseDestinationFolder: { args: [defaultPath: string]; result: string | null }
  chooseDownloadFile: { args: []; result: string | null }
  chooseArchiveFile: { args: []; result: string | null }
  choosePackSources: { args: [mode: 'files' | 'folder']; result: string[] }
  chooseSaveArchivePath: { args: [defaultPath?: string]; result: string | null }
  readClipboardText: { args: []; result: string }
  revealDownload: { args: [id: string]; result: boolean }
  openDownload: { args: [id: string]; result: boolean }
  revealPath: { args: [targetPath: string]; result: boolean }
  openPath: { args: [targetPath: string]; result: boolean }
  startDownload: { args: [request: StartDownloadRequest, linkId?: string]; result: string }
  listDownloads: { args: []; result: DownloadUpdate[] }
  listHistory: { args: []; result: FinishedDownload[] }
  clearHistory: { args: []; result: void }
  networkUsage: { args: []; result: Record<string, number> }
  resetNetworkUsage: { args: [id: string]; result: void }
  freeSpace: { args: [dir: string]; result: number | null }
  torrentFiles: { args: [id: string]; result: TorrentFileEntry[] }
  chooseTorrentFiles: { args: [id: string, selected: number[]]; result: void }
  torrentTrackers: { args: [id: string]; result: TorrentTrackersResult }
  addTorrentTrackers: { args: [id: string, trackers: string[]]; result: TorrentTrackersResult }
  pauseDownload: { args: [id: string]; result: void }
  resumeDownload: { args: [id: string]; result: void }
  startNext: { args: [id: string]; result: void }
  moveInQueue: { args: [id: string, by: -1 | 1]; result: void }
  relinkDownload: { args: [id: string, url: string, options?: { force?: boolean }]; result: void }
  setDownloadNetwork: { args: [id: string, networkId: string, enabled: boolean]; result: void }
  cancelDownload: { args: [id: string]; result: void }
  removeDownload: { args: [id: string, options?: { trashFile?: boolean }]; result: void }
  pendingLinks: { args: []; result: PendingLink[] }
  resumeFromLink: { args: [linkId: string, downloadId: string]; result: void }
  dismissLink: { args: [id: string]; result: void }
  usenetServer: { args: []; result: UsenetServer | null }
  saveUsenetServer: { args: [server: UsenetServerInput]; result: UsenetServer }
  saveUsenetBackup: { args: [server: UsenetServerInput | null]; result: UsenetServer }
  testUsenetServer: { args: [server: UsenetServerInput, backup?: boolean]; result: void }
  // Archive & Unified Task Channels
  detectArchive: { args: [filePath: string]; result: ArchiveDetectResult }
  inspectArchive: {
    args: [
      archivePath: string,
      options?: {
        password?: string
        outputDir?: string
        keepArchive?: boolean
        keepFreeBytes?: number
      }
    ]
    result: ArchiveInspection
  }
  extractArchive: { args: [options: ArchiveExtractOptions]; result: string }
  createArchive: { args: [options: ArchiveCreateOptions]; result: string }
  testArchive: { args: [options: ArchiveTestOptions]; result: string }
  restoreArchive: { args: [archivePath: string, outputDir?: string]; result: ArchiveRestoreResult }
  listTasks: { args: []; result: FastoTask[] }
  listTaskHistory: { args: []; result: FastoTask[] }
  clearTaskHistory: { args: []; result: void }
  pauseTask: { args: [taskId: string]; result: void }
  resumeTask: { args: [taskId: string, password?: string]; result: void }
  cancelTask: { args: [taskId: string]; result: void }
  retryTask: { args: [taskId: string, password?: string]; result: void }
  setTaskPriority: { args: [taskId: string, priority: TaskPriority]; result: void }
  removeTask: { args: [taskId: string, options?: { trashFile?: boolean }]; result: void }
  storageOverview: { args: []; result: StorageOverview }
  cleanupTempStorage: { args: []; result: number }
  recentLogs: { args: [limit?: number]; result: LogEntry[] }
}
