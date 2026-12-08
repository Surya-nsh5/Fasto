import { Activity, Archive, Download, History, Settings } from 'lucide-react'
import { cn } from 'cn'
import { useAppStore, type NavTab } from '../store/useAppStore'
import { TITLE_BAR_HEIGHT } from '../theme'
import { FastoLogo } from './FastoLogo'

const isMac = window.fasto.platform === 'darwin'

const TABS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'archives', label: 'Archives', icon: Archive },
  { id: 'tasks', label: 'Tasks', icon: Activity },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings }
]

export function TitleBar(): React.JSX.Element {
  const activeTab = useAppStore((store) => store.activeTab)
  const setActiveTab = useAppStore((store) => store.setActiveTab)
  const setView = useAppStore((store) => store.setView)
  const activeTaskCount = useAppStore(
    (store) =>
      Object.values(store.tasks).filter(
        (t) => t.status === 'running' || t.status === 'preparing' || t.status === 'queued'
      ).length
  )

  return (
    <div
      style={{ height: TITLE_BAR_HEIGHT }}
      className={`flex shrink-0 items-center justify-between border-b-[0.5px] border-border bg-card [-webkit-app-region:drag] ${
        isMac ? 'pl-[84px] pr-4' : 'pl-4 pr-[144px]'
      }`}
    >
      <div className="flex items-center gap-2">
        <FastoLogo className="size-[18px] shrink-0" />
        <span className="font-mono text-[12px] font-bold tracking-[0.18em] text-foreground">
          FASTO
        </span>
      </div>

      <nav
        aria-label="Primary navigation"
        className="flex items-center gap-1 [-webkit-app-region:no-drag]"
      >
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id)
                if (id === 'downloads') setView({ name: 'list' })
              }}
              className={cn(
                'flex h-7 cursor-default items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-medium transition-colors',
                active
                  ? 'bg-background text-foreground shadow-[0_0_0_0.5px_var(--border)]'
                  : 'text-muted-foreground hover:bg-background/50 hover:text-foreground'
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              <span>{label}</span>
              {id === 'tasks' && activeTaskCount > 0 && (
                <span className="ml-0.5 rounded-full bg-[var(--color-wifi-bg)] px-1.5 py-[1px] font-mono text-[10px] font-semibold text-[var(--color-wifi)] tabular-nums">
                  {activeTaskCount}
                </span>
              )}
            </button>
          )
        })}
      </nav>
    </div>
  )
}
