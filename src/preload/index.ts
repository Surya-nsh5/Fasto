import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { IpcChannels } from '../shared/ipc-channels'
import type { IpcContract } from '../shared/ipc-contract'
import type {
  AppSettings,
  ArchiveCreateOptions,
  ArchiveExtractOptions,
  ArchiveTestOptions,
  DownloadUpdate,
  FastoTask,
  InitialState,
  MagnetCheckStatus,
  NetworkInterfaceInfo,
  TaskPriority,
  UsenetServerInput
} from '../shared/types'

function invoke<K extends keyof IpcContract>(
  channel: K,
  ...args: IpcContract[K]['args']
): Promise<IpcContract[K]['result']> {
  return ipcRenderer.invoke(IpcChannels[channel], ...args)
}

const initialState = ipcRenderer.sendSync(IpcChannels.getInitialState) as InitialState

const fastoApi = {
  platform: process.platform,
  initialState,

  listInterfaces: () => invoke('listInterfaces'),
  deviceBindingSupported: () => invoke('deviceBindingSupported'),
  openNetworkSettings: () => invoke('openNetworkSettings'),
  updateSettings: (patch: AppSettings) => invoke('updateSettings', patch),
  probeUrl: (url: string) => invoke('probeUrl', url),
  chooseDestinationFolder: (defaultPath: string) => invoke('chooseDestinationFolder', defaultPath),
  chooseDownloadFile: () => invoke('chooseDownloadFile'),
  chooseArchiveFile: () => invoke('chooseArchiveFile'),
  choosePackSources: (mode: 'files' | 'folder') => invoke('choosePackSources', mode),
  chooseSaveArchivePath: (defaultPath?: string) => invoke('chooseSaveArchivePath', defaultPath),
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  readClipboardText: () => invoke('readClipboardText'),
  revealDownload: (id: string) => invoke('revealDownload', id),
  openDownload: (id: string) => invoke('openDownload', id),
  revealPath: (targetPath: string) => invoke('revealPath', targetPath),
  openPath: (targetPath: string) => invoke('openPath', targetPath),
  startDownload: (request: IpcContract['startDownload']['args'][0], linkId?: string) =>
    invoke('startDownload', request, linkId),
  listDownloads: () => invoke('listDownloads'),
  listHistory: () => invoke('listHistory'),
  clearHistory: () => invoke('clearHistory'),
  networkUsage: () => invoke('networkUsage'),
  resetNetworkUsage: (id: string) => invoke('resetNetworkUsage', id),
  freeSpace: (dir: string) => invoke('freeSpace', dir),
  torrentFiles: (downloadId: string) => invoke('torrentFiles', downloadId),
  chooseTorrentFiles: (downloadId: string, selected: number[]) =>
    invoke('chooseTorrentFiles', downloadId, selected),
  torrentTrackers: (downloadId: string) => invoke('torrentTrackers', downloadId),
  addTorrentTrackers: (downloadId: string, trackers: string[]) =>
    invoke('addTorrentTrackers', downloadId, trackers),
  pauseDownload: (downloadId: string) => invoke('pauseDownload', downloadId),
  resumeDownload: (downloadId: string) => invoke('resumeDownload', downloadId),
  startNext: (downloadId: string) => invoke('startNext', downloadId),
  moveInQueue: (downloadId: string, by: -1 | 1) => invoke('moveInQueue', downloadId, by),
  relinkDownload: (downloadId: string, url: string, options?: { force?: boolean }) =>
    invoke('relinkDownload', downloadId, url, options),
  setDownloadNetwork: (downloadId: string, networkId: string, enabled: boolean) =>
    invoke('setDownloadNetwork', downloadId, networkId, enabled),
  cancelDownload: (downloadId: string) => invoke('cancelDownload', downloadId),
  removeDownload: (downloadId: string, options?: { trashFile?: boolean }) =>
    invoke('removeDownload', downloadId, options),
  pendingLinks: () => invoke('pendingLinks'),
  resumeFromLink: (linkId: string, downloadId: string) =>
    invoke('resumeFromLink', linkId, downloadId),
  dismissLink: (id: string) => invoke('dismissLink', id),
  usenetServer: () => invoke('usenetServer'),
  saveUsenetServer: (server: UsenetServerInput) => invoke('saveUsenetServer', server),
  saveUsenetBackup: (server: UsenetServerInput | null) => invoke('saveUsenetBackup', server),
  testUsenetServer: (server: UsenetServerInput, backup?: boolean) =>
    invoke('testUsenetServer', server, backup),

  // Archive & Unified Task APIs
  detectArchive: (filePath: string) => invoke('detectArchive', filePath),
  inspectArchive: (archivePath: string, options?: IpcContract['inspectArchive']['args'][1]) =>
    invoke('inspectArchive', archivePath, options),
  extractArchive: (options: ArchiveExtractOptions) => invoke('extractArchive', options),
  createArchive: (options: ArchiveCreateOptions) => invoke('createArchive', options),
  testArchive: (options: ArchiveTestOptions) => invoke('testArchive', options),
  restoreArchive: (archivePath: string, outputDir?: string) =>
    invoke('restoreArchive', archivePath, outputDir),

  listTasks: () => invoke('listTasks'),
  listTaskHistory: () => invoke('listTaskHistory'),
  clearTaskHistory: () => invoke('clearTaskHistory'),
  pauseTask: (taskId: string) => invoke('pauseTask', taskId),
  resumeTask: (taskId: string, password?: string) => invoke('resumeTask', taskId, password),
  cancelTask: (taskId: string) => invoke('cancelTask', taskId),
  retryTask: (taskId: string, password?: string) => invoke('retryTask', taskId, password),
  setTaskPriority: (taskId: string, priority: TaskPriority) =>
    invoke('setTaskPriority', taskId, priority),
  removeTask: (taskId: string, options?: { trashFile?: boolean }) =>
    invoke('removeTask', taskId, options),

  storageOverview: () => invoke('storageOverview'),
  cleanupTempStorage: () => invoke('cleanupTempStorage'),
  recentLogs: (limit?: number) => invoke('recentLogs', limit),

  onLinkReceived: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on(IpcChannels.linkReceived, listener)
    return () => ipcRenderer.removeListener(IpcChannels.linkReceived, listener)
  },

  onDownloadUpdated: (callback: (update: DownloadUpdate) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, update: DownloadUpdate): void => callback(update)
    ipcRenderer.on(IpcChannels.downloadUpdated, listener)
    return () => ipcRenderer.removeListener(IpcChannels.downloadUpdated, listener)
  },

  onHistoryChanged: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on(IpcChannels.historyChanged, listener)
    return () => ipcRenderer.removeListener(IpcChannels.historyChanged, listener)
  },

  onNetworksChanged: (callback: (networks: NetworkInterfaceInfo[]) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, networks: NetworkInterfaceInfo[]): void =>
      callback(networks)
    ipcRenderer.on(IpcChannels.networksChanged, listener)
    return () => ipcRenderer.removeListener(IpcChannels.networksChanged, listener)
  },

  onMagnetCheckStatus: (callback: (status: MagnetCheckStatus) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, status: MagnetCheckStatus): void => callback(status)
    ipcRenderer.on(IpcChannels.magnetCheckStatus, listener)
    return () => ipcRenderer.removeListener(IpcChannels.magnetCheckStatus, listener)
  },

  onTaskUpdated: (callback: (task: FastoTask) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, task: FastoTask): void => callback(task)
    ipcRenderer.on(IpcChannels.taskUpdated, listener)
    return () => ipcRenderer.removeListener(IpcChannels.taskUpdated, listener)
  },

  onTaskHistoryChanged: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on(IpcChannels.taskHistoryChanged, listener)
    return () => ipcRenderer.removeListener(IpcChannels.taskHistoryChanged, listener)
  }
}

export type FastoApi = typeof fastoApi

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('fasto', fastoApi)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.fasto = fastoApi
}
