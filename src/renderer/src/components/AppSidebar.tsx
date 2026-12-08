import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FolderArchive,
  Gauge,
  History,
  PackagePlus,
  PauseCircle,
  Settings
} from 'lucide-react'
import { cn } from 'cn'
import { useEffect, useState } from 'react'
import { useAppStore, type DownloadFilter } from '../store/useAppStore'
import { TITLE_BAR_HEIGHT } from '../theme'
import { FastoLogo } from './FastoLogo'

const isMac = window.fasto.platform === 'darwin'

interface NavItem {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  active: boolean
  /** A section parent: highlighted quietly while one of its children is. */
  parent?: boolean
  count?: number
  onSelect: () => void
}

function useNav(): { label: string; items: NavItem[] }[] {
  const activeTab = useAppStore((s) => s.activeTab)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const setView = useAppStore((s) => s.setView)
  const downloadFilter = useAppStore((s) => s.downloadFilter)
  const setDownloadFilter = useAppStore((s) => s.setDownloadFilter)
  const archiveMode = useAppStore((s) => s.archiveMode)
  const setArchiveMode = useAppStore((s) => s.setArchiveMode)
  const downloads = useAppStore((s) => s.downloads)
  const history = useAppStore((s) => s.history)
  const tasks = useAppStore((s) => s.tasks)

  const downloadList = Object.values(downloads)
  const activeDownloads = downloadList.filter(
    (d) => d.status === 'downloading' || d.status === 'paused'
  ).length
  const queuedDownloads = downloadList.filter((d) => d.status === 'queued').length
  const activeTasks = Object.values(tasks).filter((t) =>
    ['running', 'preparing', 'queued'].includes(t.status)
  ).length
  const archiveTasks = Object.values(tasks).filter(
    (t) => t.kind !== 'download' && ['running', 'preparing', 'queued'].includes(t.status)
  ).length

  const showDownloads = (filter: DownloadFilter): void => {
    setActiveTab('downloads')
    setView({ name: 'list' })
    setDownloadFilter(filter)
  }

  return [
    {
      label: 'Downloads',
      items: [
        {
          id: 'downloads-all',
          label: 'All Downloads',
          icon: Download,
          active: activeTab === 'downloads' && downloadFilter === 'all',
          count: downloadList.length || undefined,
          onSelect: () => showDownloads('all')
        },
        {
          id: 'downloads-active',
          label: 'Active',
          icon: Gauge,
          active: activeTab === 'downloads' && downloadFilter === 'progress',
          count: activeDownloads || undefined,
          onSelect: () => showDownloads('progress')
        },
        {
          id: 'downloads-queued',
          label: 'Queued',
          icon: PauseCircle,
          active: activeTab === 'downloads' && downloadFilter === 'queued',
          count: queuedDownloads || undefined,
          onSelect: () => showDownloads('queued')
        },
        {
          id: 'downloads-completed',
          label: 'Completed',
          icon: CheckCircle2,
          active: activeTab === 'downloads' && downloadFilter === 'finished',
          count: history.length || undefined,
          onSelect: () => showDownloads('finished')
        }
      ]
    },
    {
      label: 'Archives',
      items: [
        {
          id: 'archives-manager',
          label: 'Archive Manager',
          icon: FileArchive,
          parent: activeTab === 'archives',
          active: false,
          onSelect: () => {
            setActiveTab('archives')
            setArchiveMode('extract')
          }
        },
        {
          id: 'archives-extract',
          label: 'Extract',
          icon: FolderArchive,
          active: activeTab === 'archives' && archiveMode === 'extract',
          count: archiveTasks || undefined,
          onSelect: () => {
            setActiveTab('archives')
            setArchiveMode('extract')
          }
        },
        {
          id: 'archives-create',
          label: 'Create Archive',
          icon: PackagePlus,
          active: activeTab === 'archives' && archiveMode === 'create',
          onSelect: () => {
            setActiveTab('archives')
            setArchiveMode('create')
          }
        }
      ]
    },
    {
      label: 'Management',
      items: [
        {
          id: 'tasks',
          label: 'Task Manager',
          icon: Activity,
          active: activeTab === 'tasks',
          count: activeTasks || undefined,
          onSelect: () => setActiveTab('tasks')
        },
        {
          id: 'history',
          label: 'History',
          icon: History,
          active: activeTab === 'history',
          onSelect: () => setActiveTab('history')
        }
      ]
    },
    {
      label: 'Preferences',
      items: [
        {
          id: 'settings',
          label: 'Settings',
          icon: Settings,
          active: activeTab === 'settings',
          onSelect: () => setActiveTab('settings')
        }
      ]
    }
  ]
}

function NavRow({
  item,
  collapsed,
  child = false
}: {
  item: NavItem
  collapsed: boolean
  child?: boolean
}): React.JSX.Element {
  const Icon = item.icon
  const active = item.active
  const parent = item.parent && !active
  return (
    <button
      type="button"
      title={collapsed ? item.label : undefined}
      aria-current={active ? 'page' : undefined}
      onClick={item.onSelect}
      className={cn(
        'relative flex w-full items-center gap-2.5 rounded-md py-2 text-left transition-colors duration-150',
        collapsed ? 'justify-center px-0' : child ? 'pr-2 pl-8' : 'px-2.5',
        active
          ? 'bg-[var(--gold-bg)] text-foreground'
          : parent
            ? 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-foreground'
            : 'text-muted-foreground hover:bg-[var(--bg-tertiary)] hover:text-foreground'
      )}
    >
      {active && (
        <span
          aria-hidden
          className="absolute top-1/2 left-0 h-4 w-[2px] -translate-y-1/2 rounded-full bg-[var(--gold)]"
        />
      )}
      <Icon
        className={cn(
          'size-4 shrink-0',
          active ? 'text-[var(--gold)]' : parent ? 'text-[var(--text-secondary)]' : undefined
        )}
      />
      {!collapsed && (
        <>
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-[13px] leading-none',
              active ? 'font-semibold' : 'font-medium'
            )}
          >
            {item.label}
          </span>
          {item.count !== undefined && (
            <span
              className={cn(
                'shrink-0 rounded-full px-1.5 py-[1px] font-mono text-[10.5px] leading-none tabular-nums',
                active
                  ? 'bg-[var(--gold-bg)] text-[var(--gold)]'
                  : 'bg-[var(--bg-tertiary)] text-muted-foreground'
              )}
            >
              {item.count}
            </span>
          )}
        </>
      )}
    </button>
  )
}

/** Left navigation rail. Collapses to icons at narrow widths and on demand. */
export function AppSidebar(): React.JSX.Element {
  const groups = useNav()
  const interfaces = useAppStore((s) => s.interfaces)
  const appVersion = window.fasto.initialState.appVersion
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 980px)').matches)

  useEffect(() => {
    const query = window.matchMedia('(max-width: 980px)')
    const onChange = (event: MediaQueryListEvent): void => setCollapsed(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  const online = interfaces.length > 0

  return (
    <aside
      className={cn(
        'relative flex h-full shrink-0 flex-col border-r-[0.5px] border-border bg-[var(--sidebar-bg)] transition-[width] duration-200 ease-out',
        collapsed ? 'w-[68px]' : 'w-[232px]'
      )}
    >
      {/* Brand + collapse. Doubles as the window drag band on the left. */}
      <div
        className={cn(
          'drag-region flex shrink-0 items-center gap-2.5 px-3',
          isMac ? 'pt-8 pb-3' : 'border-b-[0.5px] border-border-subtle'
        )}
        style={isMac ? undefined : { height: TITLE_BAR_HEIGHT }}
      >
        <div
          className={cn('flex min-w-0 flex-1 items-center gap-2.5', collapsed && 'justify-center')}
        >
          <FastoLogo className="size-[22px] shrink-0" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-mono text-[13px] leading-none font-bold tracking-[0.18em]">
                FASTO
              </div>
              <div className="mt-1 text-[10.5px] leading-none tracking-[0.1em] text-muted-foreground uppercase">
                Download & Archive
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={() => setCollapsed((value) => !value)}
          className={cn(
            'no-drag flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[var(--bg-tertiary)] hover:text-foreground',
            collapsed && 'hidden'
          )}
        >
          {collapsed ? <ChevronRight className="size-3.5" /> : <ChevronLeft className="size-3.5" />}
        </button>
      </div>

      <nav aria-label="Primary" className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {groups.map((group, groupIndex) => (
          <div key={group.label} className={cn(groupIndex > 0 && 'mt-4')}>
            {!collapsed ? (
              <div className="mb-1.5 px-2.5">
                <span className="text-[10.5px] leading-none font-semibold tracking-[0.12em] text-[var(--text-tertiary)] uppercase">
                  {group.label}
                </span>
              </div>
            ) : (
              groupIndex > 0 && <div className="mx-auto mb-2 h-px w-5 bg-border" />
            )}
            <div className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <NavRow
                  key={item.id}
                  item={item}
                  collapsed={collapsed}
                  child={group.label === 'Downloads' || group.label === 'Archives'}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* System footer: connectivity and version (About is one click away). */}
      <div className="shrink-0 border-t-[0.5px] border-border-subtle px-2.5 py-2.5">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <span
              className={cn(
                'size-2 rounded-full',
                online ? 'bg-[var(--color-success)]' : 'bg-[var(--color-danger)]'
              )}
              title={online ? `${interfaces.length} network(s) online` : 'No network connected'}
            />
            <span
              title={`FASTO ${appVersion ?? 'dev'}`}
              className="font-mono text-[10.5px] text-muted-foreground"
            >
              {appVersion ?? 'dev'}
            </span>
          </div>
        ) : (
          <div className="rounded-md border-[0.5px] border-border-subtle bg-background/40 px-2 py-1.5">
            <div className="flex items-center gap-1.5">
              <span
                className={cn(
                  'size-1.5 shrink-0 rounded-full',
                  online ? 'bg-[var(--color-success)]' : 'bg-[var(--color-danger)]'
                )}
              />
              <span className="truncate text-[11.5px] text-[var(--text-secondary)]">
                {online
                  ? `${interfaces.length} network${interfaces.length === 1 ? '' : 's'} connected`
                  : 'No network connected'}
              </span>
            </div>
            <div className="mt-1 truncate font-mono text-[11px] text-[var(--text-tertiary)]">
              FASTO {appVersion ?? 'dev'}
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
