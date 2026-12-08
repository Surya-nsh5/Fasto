import type { FastoTask } from '@shared/types'
import { Archive, Bell, CheckCircle2, Download, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { formatPercent, formatWhen } from '../utils/format'
import { ProgressBar } from './ProgressBar'
import { StatusBadge } from './StatusBadge'
import { Button } from './ui/button'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

function taskIcon(task: FastoTask): React.ComponentType<{ className?: string }> {
  if (task.kind === 'download') return Download
  if (task.kind === 'archive-test') return ShieldCheck
  return Archive
}

function taskTone(task: FastoTask): 'success' | 'warning' | 'danger' | 'neutral' | 'gold' {
  if (task.status === 'running') return 'success'
  if (task.status === 'preparing') return 'warning'
  if (task.status === 'failed') return 'danger'
  if (task.status === 'paused') return 'gold'
  if (task.status === 'queued') return 'neutral'
  if (task.status === 'completed') return 'success'
  return 'neutral'
}

/** Bell menu: what is running right now and what recently finished, all from live task state. */
export function NotificationsMenu(): React.JSX.Element {
  const tasks = useAppStore((s) => s.tasks)
  const taskHistory = useAppStore((s) => s.taskHistory)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const active = Object.values(tasks)
    .filter((task) => ['running', 'preparing', 'queued', 'paused'].includes(task.status))
    .sort((a, b) => b.timestamps.createdAt - a.timestamps.createdAt)
  const recent = taskHistory.slice(0, 5)
  const running = active.filter((task) => task.status === 'running').length

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`Activity${active.length > 0 ? `, ${active.length} active` : ''}`}
            className="no-drag relative flex size-7 shrink-0 items-center justify-center rounded-md border-[0.5px] border-border bg-[var(--bg-tertiary)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-foreground"
          >
            <Bell className="size-3.5" />
            {(running > 0 || active.length > 0) && (
              <span
                className="absolute -top-0.5 -right-0.5 size-2 rounded-full border border-[var(--bg-secondary)] bg-[var(--gold)]"
                style={
                  running > 0 ? { animation: 'fasto-glow 2.4s ease-in-out infinite' } : undefined
                }
              />
            )}
          </button>
        }
      />
      <PopoverContent align="end" className="w-[340px] gap-0 p-0">
        <div className="flex items-center justify-between border-b-[0.5px] border-border px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold tracking-[0.16em] uppercase">
              Activity
            </span>
            {active.length > 0 && (
              <StatusBadge tone="success" dot pulse>
                {active.length} live
              </StatusBadge>
            )}
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('tasks')}
            className="font-mono text-[11px] text-muted-foreground hover:text-[var(--gold)]"
          >
            Task manager →
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto">
          {active.length === 0 && recent.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12.5px] text-muted-foreground">
              Nothing running. Started downloads and archive operations report here.
            </div>
          ) : (
            <>
              {active.length > 0 && (
                <div className="px-3.5 pt-2.5">
                  <div className="mb-1.5 font-mono text-[8.5px] tracking-[0.16em] text-[var(--text-tertiary)] uppercase">
                    In progress
                  </div>
                  <div className="flex flex-col gap-2">
                    {active.slice(0, 4).map((task) => {
                      const Icon = taskIcon(task)
                      const percent = task.progress.percent ?? 0
                      return (
                        <div key={task.id} className="rounded-md border-[0.5px] border-border p-2">
                          <div className="flex items-center gap-1.5">
                            <Icon
                              className={`size-3 shrink-0 ${
                                task.kind === 'download'
                                  ? 'text-[var(--color-success)]'
                                  : 'text-[var(--gold)]'
                              }`}
                            />
                            <span className="min-w-0 flex-1 truncate text-[12px] font-medium">
                              {task.title}
                            </span>
                            <StatusBadge tone={taskTone(task)}>{task.status}</StatusBadge>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <ProgressBar
                              value={percent}
                              height="h-1"
                              tone={task.status === 'paused' ? 'muted' : 'gold'}
                              dimmed={task.status === 'queued'}
                            />
                            <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                              {task.progress.totalBytes
                                ? `${formatPercent(task.progress.processedBytes, task.progress.totalBytes)}%`
                                : task.status}
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {recent.length > 0 && (
                <div className="px-3.5 pt-3 pb-2">
                  <div className="mb-1.5 font-mono text-[8.5px] tracking-[0.16em] text-[var(--text-tertiary)] uppercase">
                    Recently finished
                  </div>
                  <div className="flex flex-col">
                    {recent.map((task) => {
                      const Icon = taskIcon(task)
                      const done = task.status === 'completed'
                      return (
                        <div
                          key={task.id}
                          className="flex items-center gap-2 border-b-[0.5px] border-border-subtle py-1.5 last:border-0"
                        >
                          <Icon className="size-3 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 flex-1 truncate text-[12px]">{task.title}</span>
                          {done ? (
                            <CheckCircle2 className="size-3 shrink-0 text-[var(--color-success)]" />
                          ) : (
                            <TriangleAlert className="size-3 shrink-0 text-[var(--color-danger)]" />
                          )}
                          <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                            {formatWhen(
                              task.timestamps.completedAt ?? task.timestamps.createdAt,
                              now
                            )}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="border-t-[0.5px] border-border p-2">
          <Button
            size="sm"
            variant="secondary"
            className="w-full"
            onClick={() => setActiveTab('tasks')}
          >
            Open task manager
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
