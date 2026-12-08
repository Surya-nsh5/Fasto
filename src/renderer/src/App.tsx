import type { DownloadState, FinishedDownload } from '@shared/types'
import { AppHeader } from './components/AppHeader'
import { DownloadActionsProvider } from './components/DownloadActionsProvider'
import { LimitsDialog } from './components/LimitsDialog'
import { NetworkBindingDialog } from './components/NetworkBindingDialog'
import { NewDownloadDialog } from './components/NewDownloadDialog'
import { StatusBar } from './components/StatusBar'
import { TooltipProvider } from './components/ui/tooltip'
import { useDownloadEvents } from './hooks/useDownloadEvents'
import { useNetworkEvents } from './hooks/useNetworks'
import {
  useNewDownloadShortcuts,
  useOpenedLinks,
  useSettingsShortcuts
} from './hooks/useOpenedLinks'
import { ArchivesScreen } from './screens/ArchivesScreen'
import { CompleteScreen } from './screens/CompleteScreen'
import { DownloadingScreen } from './screens/DownloadingScreen'
import { DownloadsScreen } from './screens/DownloadsScreen'
import { ErrorScreen } from './screens/ErrorScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { StorageScreen } from './screens/StorageScreen'
import { TaskManagerScreen } from './screens/TaskManagerScreen'
import { useAppStore } from './store/useAppStore'

function assertNever(status: never): never {
  throw new Error(`Unhandled download status: ${String(status)}`)
}

function renderDownload(download: DownloadState | FinishedDownload): React.JSX.Element {
  if ('unitsWritten' in download) return <CompleteScreen download={download} />
  switch (download.status) {
    case 'queued':
    case 'downloading':
    case 'paused':
      return <DownloadingScreen download={download} />
    case 'completed':
      return <CompleteScreen download={download} />
    case 'error':
    case 'cancelled':
      return <ErrorScreen download={download} />
    default:
      return assertNever(download.status)
  }
}

function DownloadsTab(): React.JSX.Element {
  const shown = useAppStore((store) => {
    const { view } = store
    if (view.name !== 'download') return null
    return store.downloads[view.id] ?? store.history.find((entry) => entry.id === view.id) ?? null
  })
  const cancelled = shown && !('unitsWritten' in shown) && shown.status === 'cancelled'
  return shown && !cancelled ? renderDownload(shown) : <DownloadsScreen />
}

function CurrentScreen(): React.JSX.Element {
  const activeTab = useAppStore((store) => store.activeTab)
  switch (activeTab) {
    case 'downloads':
      return <DownloadsTab />
    case 'archives':
      return <ArchivesScreen />
    case 'tasks':
      return <TaskManagerScreen />
    case 'history':
      return <HistoryScreen />
    case 'storage':
      return <StorageScreen />
    case 'settings':
      return <SettingsScreen />
  }
}

function SettingsModal(): React.JSX.Element {
  const open = useAppStore((store) => store.settingsOpen)
  const page = useAppStore((store) => store.settingsPage)
  const showSchedule = useAppStore((store) => store.settingsShowSchedule)
  const setPage = useAppStore((store) => store.setSettingsPage)
  const close = useAppStore((store) => store.closeSettings)

  return (
    <LimitsDialog
      open={open}
      showSchedule={showSchedule}
      onOpenChange={(next) => !next && close()}
      page={page}
      onPageChange={setPage}
    />
  )
}

function AppDialogs(): React.JSX.Element {
  useOpenedLinks()
  useNewDownloadShortcuts()
  useSettingsShortcuts()
  return (
    <>
      <NewDownloadDialog />
      <NetworkBindingDialog />
      <SettingsModal />
    </>
  )
}

function App(): React.JSX.Element {
  useDownloadEvents()
  useNetworkEvents()

  return (
    <TooltipProvider>
      <DownloadActionsProvider>
        <div className="flex h-full flex-col overflow-hidden bg-background text-foreground">
          <AppHeader />
          <main className="min-h-0 flex-1 overflow-hidden">
            <CurrentScreen />
          </main>
          <StatusBar />
          <AppDialogs />
        </div>
      </DownloadActionsProvider>
    </TooltipProvider>
  )
}

export default App
