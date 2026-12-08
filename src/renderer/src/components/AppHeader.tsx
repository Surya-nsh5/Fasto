import { cn } from 'cn'
import { Activity, Download, FileArchive, History, Plus, Search, Settings } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { FastoLogo } from './FastoLogo'
import { GlobalSearch } from './GlobalSearch'
import { NotificationsMenu } from './NotificationsMenu'
import { Button } from './ui/button'

const isMac = window.fasto.platform === 'darwin'
const SEARCH_SHORTCUT = isMac ? '⌘K' : 'Ctrl K'

function NavTab({
  label,
  icon: Icon,
  active,
  onSelect
}: {
  label: string
  icon: React.ComponentType<{ className?: string }>
  active: boolean
  onSelect: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? 'page' : undefined}
      title={label}
      className={cn(
        'flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors',
        active
          ? 'bg-[var(--gold-bg)] text-foreground'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-foreground'
      )}
    >
      <Icon className={cn('size-4 shrink-0', active && 'text-[var(--gold)]')} />
      <span className="max-[1080px]:hidden">{label}</span>
    </button>
  )
}

/** Horizontal application chrome: brand/home, the four primary destinations and utilities. */
export function AppHeader(): React.JSX.Element {
  const activeTab = useAppStore((s) => s.activeTab)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const setView = useAppStore((s) => s.setView)
  const openNewDownload = useAppStore((s) => s.openNewDownload)
  const [searchOpen, setSearchOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((isMac ? event.metaKey : event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const primary = [
    {
      id: 'downloads',
      label: 'Downloads',
      icon: Download,
      active: activeTab === 'downloads',
      onSelect: () => {
        setActiveTab('downloads')
        setView({ name: 'list' })
      }
    },
    {
      id: 'archives',
      label: 'Archives',
      icon: FileArchive,
      active: activeTab === 'archives',
      onSelect: () => setActiveTab('archives')
    },
    {
      id: 'history',
      label: 'History',
      icon: History,
      active: activeTab === 'history',
      onSelect: () => setActiveTab('history')
    },
    {
      id: 'tasks',
      label: 'Task Manager',
      icon: Activity,
      active: activeTab === 'tasks',
      onSelect: () => setActiveTab('tasks')
    }
  ]

  return (
    <>
      <header
        className={cn(
          'drag-region flex h-12 shrink-0 items-center gap-2 border-b-[0.5px] border-border bg-background pl-3',
          isMac ? 'pr-3 pl-[84px]' : 'pr-[148px]'
        )}
      >
        {/* Brand */}
        <div className="flex shrink-0 items-center gap-2.5 px-1">
          <FastoLogo className="size-[22px] shrink-0" />
          <span className="font-mono text-[13px] leading-none font-bold tracking-[0.18em] max-[900px]:hidden">
            FASTO
          </span>
        </div>

        <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-[var(--border-subtle)]" />

        <nav aria-label="Primary" className="no-drag flex min-w-0 items-center gap-0.5">
          {primary.map((entry) => (
            <NavTab
              key={entry.id}
              label={entry.label}
              icon={entry.icon}
              active={entry.active}
              onSelect={entry.onSelect}
            />
          ))}
        </nav>

        <div className="flex-1" />

        <div className="no-drag flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search FASTO"
            title={`Search (${SEARCH_SHORTCUT})`}
            className="flex h-8 w-8 items-center justify-center gap-2 rounded-md border-[0.5px] border-border bg-[var(--bg-tertiary)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-foreground min-[1200px]:w-[190px] min-[1200px]:justify-start min-[1200px]:px-2.5"
          >
            <Search className="size-3.5 shrink-0" />
            <span className="hidden flex-1 text-left text-[12.5px] min-[1200px]:inline">
              Search
            </span>
            <kbd className="hidden font-mono text-[10px] text-[var(--text-tertiary)] min-[1200px]:inline">
              {SEARCH_SHORTCUT}
            </kbd>
          </button>

          <NotificationsMenu />

          <Button type="button" size="sm" onClick={() => openNewDownload()}>
            <Plus data-icon="inline-start" />
            <span className="max-[1200px]:hidden">New download</span>
          </Button>

          <button
            type="button"
            aria-label="Settings"
            title="Settings"
            onClick={() => setActiveTab('settings')}
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-md border-[0.5px] border-border transition-colors',
              activeTab === 'settings'
                ? 'bg-[var(--gold-bg)] text-[var(--gold)]'
                : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-foreground'
            )}
          >
            <Settings className="size-3.5" />
          </button>
        </div>
      </header>

      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  )
}
