import { applyDownloadUpdate } from '@shared/downloadUpdate'
import { carryOverDevicePreferences } from '@shared/networkPreferences'
import { sameProxyEndpoint } from '@shared/proxy'
import type {
  AppSettings,
  ArchiveExistingMode,
  DownloadSchedule,
  DownloadState,
  DownloadUpdate,
  FastoTask,
  FinishedDownload,
  NetworkInterfaceInfo,
  NetworkPreference,
  NetworkPreferences,
  PendingLink,
  ProxyConfig,
  SpeedUnit,
  StorageOverview,
  ThemeSource
} from '@shared/types'
import { create } from 'zustand'

export type DownloadFilter = 'all' | 'progress' | 'queued' | 'finished' | 'failed'
export type NavTab = 'downloads' | 'archives' | 'tasks' | 'history' | 'storage' | 'settings'
export type ArchiveMode = 'extract' | 'create'
export type HistoryKindFilter = 'all' | 'download' | 'archive'

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

export type View = { name: 'list' } | { name: 'download'; id: string }

interface AppStore {
  activeTab: NavTab
  setActiveTab: (tab: NavTab) => void

  interfaces: NetworkInterfaceInfo[]
  interfacesStatus: LoadStatus
  interfacesError: string | null
  networkPreferences: NetworkPreferences
  noKeychain: boolean

  themeSource: ThemeSource
  homeDir: string
  downloadsDir: string
  archiveOutputDir: string
  tempDir: string

  downloads: Record<string, DownloadState>
  history: FinishedDownload[]
  tasks: Record<string, FastoTask>
  taskHistory: FastoTask[]
  storageOverview: StorageOverview | null

  selectedArchivePath: string | null
  openArchiveInTab: (archivePath: string) => void
  setSelectedArchivePath: (archivePath: string | null) => void
  archiveMode: ArchiveMode
  setArchiveMode: (mode: ArchiveMode) => void
  historyKindFilter: HistoryKindFilter
  setHistoryKindFilter: (filter: HistoryKindFilter) => void

  view: View
  downloadFilter: DownloadFilter
  setDownloadFilter: (filter: DownloadFilter) => void
  downloadSchedule: DownloadSchedule | undefined
  newDownloadOpen: boolean

  downloadsAtOnce: number
  maxConcurrentArchiveTasks: number
  maxConcurrentTasks: number
  speedLimit: number | undefined
  slowMode: boolean
  slowModeSpeed: number
  speedUnit: SpeedUnit

  defaultCompressionLevel: number
  keepArchiveAfterExtract: boolean
  verifyArchiveBeforeExtract: boolean
  autoExtractDownloads: boolean
  archiveExistingMode: ArchiveExistingMode
  archiveKeepFreeBytes: number
  notificationsEnabled: boolean

  draftUrl: string
  links: PendingLink[]
  shownId: string | null
  formKey: number
  startedUrl: string
  destinationDir: string
  defaultDestinationDir?: string

  loadInterfaces: () => Promise<void>
  receiveInterfaces: (interfaces: NetworkInterfaceInfo[]) => void
  setNetworkPreference: (id: string, patch: NetworkPreference) => void
  setThemeSource: (source: ThemeSource) => void
  receiveDownloadUpdate: (update: DownloadUpdate) => void
  receiveDownloadsSnapshot: (updates: DownloadUpdate[]) => void
  receiveHistory: (history: FinishedDownload[]) => void
  forgetDownload: (id: string) => void

  receiveTaskUpdate: (task: FastoTask) => void
  receiveTasksSnapshot: (tasks: FastoTask[]) => void
  receiveTaskHistory: (items: FastoTask[]) => void
  refreshStorageOverview: () => Promise<void>

  setView: (view: View) => void
  openNewDownload: (link?: string) => void
  closeNewDownload: () => void
  receiveLinks: () => Promise<void>
  showLink: (id: string) => void
  finishLink: (id: string, started: boolean) => void
  dropLink: (id: string, started: boolean) => void

  setDownloadsAtOnce: (count: number) => void
  setMaxConcurrentArchiveTasks: (count: number) => void
  setMaxConcurrentTasks: (count: number) => void
  setSpeedLimit: (bytesPerSec: number | undefined) => void
  setSlowMode: (on: boolean) => void
  setSlowModeSpeed: (bytesPerSec: number) => void
  setSpeedUnit: (unit: SpeedUnit) => void

  setArchiveOutputDir: (dir: string) => void
  setTempDir: (dir: string) => void
  setDefaultCompressionLevel: (level: number) => void
  setKeepArchiveAfterExtract: (keep: boolean) => void
  setVerifyArchiveBeforeExtract: (verify: boolean) => void
  setAutoExtractDownloads: (auto: boolean) => void
  setArchiveExistingMode: (mode: ArchiveExistingMode) => void
  setArchiveKeepFreeBytes: (bytes: number) => void
  setNotificationsEnabled: (enabled: boolean) => void

  settingsOpen: boolean
  settingsPage: string | null
  settingsShowSchedule: boolean
  openSettings: (page?: string | null, showSchedule?: boolean) => void
  closeSettings: () => void
  setSettingsPage: (page: string | null) => void
  setDraftUrl: (url: string) => void
  setDestinationDir: (dir: string) => void
  setDefaultDestinationDir: (dir?: string) => void
}

const initial = window.fasto.initialState

function persist(patch: AppSettings): void {
  window.fasto.updateSettings(patch).catch(() => {})
}

function withoutPassword({ password, ...proxy }: ProxyConfig, had: boolean): ProxyConfig {
  return { ...proxy, hasPassword: password === undefined ? had : password !== '' }
}

const letGo = new Set<string>()

export const useAppStore = create<AppStore>((set, get) => ({
  activeTab: 'downloads',
  setActiveTab: (activeTab) => set({ activeTab }),

  interfaces: [],
  interfacesStatus: 'idle',
  interfacesError: null,
  networkPreferences: initial.networkPreferences,
  noKeychain: initial.noKeychain === true,
  themeSource: initial.themeSource,

  homeDir: initial.homeDir,
  downloadsDir: initial.downloadsDir,
  archiveOutputDir: initial.archiveOutputDir || initial.downloadsDir,
  tempDir: initial.tempDir,

  downloads: {},
  history: [],
  tasks: {},
  taskHistory: [],
  storageOverview: null,

  selectedArchivePath: null,
  openArchiveInTab: (archivePath) =>
    set({ selectedArchivePath: archivePath, activeTab: 'archives', archiveMode: 'extract' }),
  setSelectedArchivePath: (selectedArchivePath) => set({ selectedArchivePath }),
  archiveMode: 'extract',
  setArchiveMode: (archiveMode) => set({ archiveMode }),
  historyKindFilter: 'all',
  setHistoryKindFilter: (historyKindFilter) => set({ historyKindFilter }),

  view: { name: 'list' },
  downloadFilter: 'all',
  setDownloadFilter: (downloadFilter) => set({ downloadFilter }),
  downloadSchedule: initial.downloadSchedule,
  newDownloadOpen: false,

  settingsOpen: false,
  settingsPage: null,
  settingsShowSchedule: false,
  openSettings: (page = null, showSchedule = false) =>
    set({
      activeTab: 'settings',
      settingsOpen: false,
      settingsPage: page,
      settingsShowSchedule: showSchedule
    }),
  closeSettings: () => set({ settingsOpen: false }),
  setSettingsPage: (settingsPage) => set({ settingsPage }),

  downloadsAtOnce: initial.downloadsAtOnce,
  maxConcurrentArchiveTasks: initial.maxConcurrentArchiveTasks,
  maxConcurrentTasks: initial.maxConcurrentTasks,
  speedLimit: initial.speedLimit,
  slowMode: initial.slowMode,
  slowModeSpeed: initial.slowModeSpeed,
  speedUnit: initial.speedUnit,

  defaultCompressionLevel: initial.defaultCompressionLevel,
  keepArchiveAfterExtract: initial.keepArchiveAfterExtract,
  verifyArchiveBeforeExtract: initial.verifyArchiveBeforeExtract,
  autoExtractDownloads: initial.autoExtractDownloads,
  archiveExistingMode: initial.archiveExistingMode,
  archiveKeepFreeBytes: initial.archiveKeepFreeBytes,
  notificationsEnabled: initial.notificationsEnabled,

  draftUrl: '',
  links: [],
  shownId: null,
  formKey: 0,
  startedUrl: '',
  defaultDestinationDir: initial.defaultDestinationDir,
  destinationDir: initial.destinationDir ?? initial.downloadsDir,

  loadInterfaces: async () => {
    if (get().interfacesStatus !== 'ready') set({ interfacesStatus: 'loading' })
    set({ interfacesError: null })
    try {
      get().receiveInterfaces(await window.fasto.listInterfaces())
    } catch (error) {
      set({
        interfacesStatus: 'error',
        interfacesError: error instanceof Error ? error.message : String(error)
      })
    }
  },

  receiveInterfaces: (interfaces) => {
    set({ interfaces, interfacesStatus: 'ready', interfacesError: null })
    const saved = get().networkPreferences
    const networkPreferences = carryOverDevicePreferences(saved, interfaces)
    if (networkPreferences !== saved) {
      set({ networkPreferences })
      persist({ networkPreferences })
    }
  },

  setNetworkPreference: (id, patch) => {
    const preferences = get().networkPreferences
    const preference = { ...preferences[id], ...patch }
    const before = preferences[id]?.proxy
    const had =
      before?.hasPassword === true &&
      preference.proxy !== undefined &&
      sameProxyEndpoint(before, preference.proxy)
    const shown = preference.proxy
      ? { ...preference, proxy: withoutPassword(preference.proxy, had) }
      : preference
    set({ networkPreferences: { ...preferences, [id]: shown } })
    persist({ networkPreferences: { ...preferences, [id]: preference } })
  },

  setThemeSource: (themeSource) => {
    set({ themeSource })
    persist({ themeSource })
  },

  receiveDownloadUpdate: (update) => {
    const { downloads, history } = get()
    if (history.some((entry) => entry.id === update.state.id)) return
    const previous = downloads[update.state.id] ?? null
    const download = applyDownloadUpdate(previous, update)
    if (!download || download === previous) return
    set({ downloads: { ...downloads, [download.id]: download } })
  },

  receiveDownloadsSnapshot: (updates) => {
    const { downloads, history } = get()
    const historyIds = new Set(history.map((entry) => entry.id))
    let next: Record<string, DownloadState> | null = null
    for (const update of updates) {
      if (historyIds.has(update.state.id)) continue
      const source = next ?? downloads
      const previous = source[update.state.id] ?? null
      const download = applyDownloadUpdate(previous, update)
      if (download && download !== previous) {
        if (!next) next = { ...downloads }
        next[download.id] = download
      }
    }
    if (next) set({ downloads: next })
  },

  receiveHistory: (history) => {
    const downloads = { ...get().downloads }
    for (const entry of history) delete downloads[entry.id]
    set({ history, downloads })
  },

  forgetDownload: (id) => {
    const { [id]: removed, ...downloads } = get().downloads
    void removed
    set({ downloads, history: get().history.filter((entry) => entry.id !== id) })
  },

  receiveTaskUpdate: (task) => {
    const tasks = { ...get().tasks }
    if (task.status === 'completed' || task.status === 'cancelled') {
      delete tasks[task.id]
      set({
        tasks,
        taskHistory: [task, ...get().taskHistory.filter((t) => t.id !== task.id)].slice(0, 500)
      })
    } else {
      tasks[task.id] = task
      set({ tasks })
    }
  },

  receiveTasksSnapshot: (list) => {
    const next: Record<string, FastoTask> = {}
    for (const task of list) next[task.id] = task
    set({ tasks: next })
  },

  receiveTaskHistory: (items) => {
    const tasks = { ...get().tasks }
    for (const item of items) {
      if (item.status === 'completed' || item.status === 'cancelled') {
        delete tasks[item.id]
      }
    }
    set({ taskHistory: items, tasks })
  },

  refreshStorageOverview: async () => {
    try {
      const storageOverview = await window.fasto.storageOverview()
      set({ storageOverview })
    } catch {
      // ignore transient statfs errors
    }
  },

  setView: (view) => set({ view }),

  openNewDownload: (link) =>
    set((state) => ({
      activeTab: 'downloads',
      newDownloadOpen: true,
      formKey: state.formKey + 1,
      ...(link === undefined ? {} : { draftUrl: link })
    })),

  closeNewDownload: () => {
    const { links, shownId } = get()
    if (shownId) return get().finishLink(shownId, false)
    if (links.length > 0) return get().showLink(links[links.length - 1].id)
    set({ newDownloadOpen: false })
  },

  receiveLinks: async () => {
    const pending = await window.fasto.pendingLinks().catch(() => [])
    const known = new Set(get().links.map((link) => link.id))
    const arrived = pending.filter((link) => !known.has(link.id) && !letGo.has(link.id))
    if (arrived.length === 0) return
    set({ links: [...get().links, ...arrived], newDownloadOpen: true, activeTab: 'downloads' })
    get().showLink(arrived[arrived.length - 1].id)
  },

  showLink: (id) => {
    const link = get().links.find((candidate) => candidate.id === id)
    if (link) set({ shownId: id, draftUrl: link.url, formKey: get().formKey + 1 })
  },

  finishLink: (id, started) => {
    const wasShown = get().shownId === id
    get().dropLink(id, started)
    if (!wasShown) return
    const left = get().links
    set({ draftUrl: '' })
    if (left.length > 0) get().showLink(left[left.length - 1].id)
    else set({ newDownloadOpen: false })
  },

  dropLink: (id, started) => {
    const { links, shownId } = get()
    if (!links.some((link) => link.id === id)) return
    letGo.add(id)
    if (!started) void window.fasto.dismissLink(id).catch(() => {})
    set({
      links: links.filter((link) => link.id !== id),
      ...(shownId === id && { shownId: null })
    })
  },

  setDownloadsAtOnce: (downloadsAtOnce) => {
    set({ downloadsAtOnce })
    persist({ downloadsAtOnce })
  },

  setMaxConcurrentArchiveTasks: (maxConcurrentArchiveTasks) => {
    set({ maxConcurrentArchiveTasks })
    persist({ maxConcurrentArchiveTasks })
  },

  setMaxConcurrentTasks: (maxConcurrentTasks) => {
    set({ maxConcurrentTasks })
    persist({ maxConcurrentTasks })
  },

  setSpeedLimit: (speedLimit) => {
    set({ speedLimit })
    persist({ speedLimit })
  },

  setSlowMode: (slowMode) => {
    set({ slowMode })
    persist({ slowMode })
  },

  setSlowModeSpeed: (slowModeSpeed) => {
    set({ slowModeSpeed })
    persist({ slowModeSpeed })
  },

  setSpeedUnit: (speedUnit) => {
    set({ speedUnit })
    persist({ speedUnit })
  },

  setArchiveOutputDir: (archiveOutputDir) => {
    set({ archiveOutputDir })
    persist({ archiveOutputDir })
  },

  setTempDir: (tempDir) => {
    set({ tempDir })
    persist({ tempDir })
  },

  setDefaultCompressionLevel: (defaultCompressionLevel) => {
    set({ defaultCompressionLevel })
    persist({ defaultCompressionLevel })
  },

  setKeepArchiveAfterExtract: (keepArchiveAfterExtract) => {
    set({ keepArchiveAfterExtract })
    persist({ keepArchiveAfterExtract })
  },

  setVerifyArchiveBeforeExtract: (verifyArchiveBeforeExtract) => {
    set({ verifyArchiveBeforeExtract })
    persist({ verifyArchiveBeforeExtract })
  },

  setAutoExtractDownloads: (autoExtractDownloads) => {
    set({ autoExtractDownloads })
    persist({ autoExtractDownloads })
  },

  setArchiveExistingMode: (archiveExistingMode) => {
    set({ archiveExistingMode })
    persist({ archiveExistingMode })
  },

  setArchiveKeepFreeBytes: (archiveKeepFreeBytes) => {
    set({ archiveKeepFreeBytes })
    persist({ archiveKeepFreeBytes })
  },

  setNotificationsEnabled: (notificationsEnabled) => {
    set({ notificationsEnabled })
    persist({ notificationsEnabled })
  },

  setDraftUrl: (draftUrl) => set({ draftUrl }),
  setDestinationDir: (destinationDir) => {
    set({ destinationDir })
    if (!get().defaultDestinationDir) {
      persist({ destinationDir })
    }
  },
  setDefaultDestinationDir: (defaultDestinationDir) => {
    set({
      defaultDestinationDir,
      destinationDir: defaultDestinationDir ?? get().downloadsDir
    })
    persist({ defaultDestinationDir })
  }
}))
