import type { FastoTask, TaskPriority } from '@shared/types'
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Download,
  FolderOpen,
  Lock,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Trash2,
  X
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { EmptyState } from '../components/EmptyState'
import { PageHeader } from '../components/PageHeader'
import { Panel, SectionLabel } from '../components/Panel'
import { ProgressBar } from '../components/ProgressBar'
import { SegmentedControl } from '../components/SegmentedControl'
import { StatusBadge, type BadgeTone } from '../components/StatusBadge'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { useFormatSpeed } from '../hooks/useFormatSpeed'
import { useAppStore } from '../store/useAppStore'
import { formatBytes, formatEta, formatWhen } from '../utils/format'

type StatusFilter = 'all' | 'running' | 'queued' | 'completed' | 'failed'
type KindFilter = 'all' | 'download' | 'archive-extract' | 'archive-create' | 'archive-test'

function statusTone(status: FastoTask['status']): BadgeTone {
  switch (status) {
    case 'queued':
      return 'neutral'
    case 'preparing':
      return 'warning'
    case 'running':
      return 'success'
    case 'paused':
      return 'gold'
    case 'completed':
      return 'success'
    case 'failed':
      return 'danger'
    case 'cancelled':
      return 'neutral'
  }
}

function kindMeta(task: FastoTask): {
  label: string
  short: string
  icon: React.ComponentType<{ className?: string }>
} {
  switch (task.kind) {
    case 'download':
      return {
        label: `Download · ${task.downloadKind.toUpperCase()}`,
        short: 'DL',
        icon: Download
      }
    case 'archive-extract':
      return { label: 'Extract archive', short: 'EXTRACT', icon: Archive }
    case 'archive-create':
      return { label: 'Create archive', short: 'PACK', icon: Archive }
    case 'archive-test':
      return { label: 'Verify archive', short: 'VERIFY', icon: ShieldCheck }
  }
}

function isRunning(status: FastoTask['status']): boolean {
  return status === 'running' || status === 'preparing'
}

function matchesStatus(task: FastoTask, filter: StatusFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'running') return isRunning(task.status)
  if (filter === 'failed') return task.status === 'failed' || task.status === 'cancelled'
  return task.status === filter
}

export function TaskManagerScreen(): React.JSX.Element {
  const tasksMap = useAppStore((s) => s.tasks)
  const taskHistory = useAppStore((s) => s.taskHistory)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const setView = useAppStore((s) => s.setView)
  const formatSpeed = useFormatSpeed()

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [passwords, setPasswords] = useState<Record<string, string>>({})
  const filterKey = `${statusFilter}\u0000${kindFilter}`
  const [expansion, setExpansion] = useState(() => ({ key: filterKey, count: 50 }))
  const visible = expansion.key === filterKey ? expansion.count : 50
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  // A failed task can still be live in `tasks` while its record is also in history: one row each.
  const allTasks = useMemo(() => {
    const active = Object.values(tasksMap)
    const activeIds = new Set(active.map((task) => task.id))
    const merged = [...active, ...taskHistory.filter((task) => !activeIds.has(task.id))]
    return merged.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority
      return b.timestamps.createdAt - a.timestamps.createdAt
    })
  }, [tasksMap, taskHistory])

  const { counts, activeCount, rows } = useMemo(() => {
    const nextCounts = { all: allTasks.length, running: 0, queued: 0, completed: 0, failed: 0 }
    let activeTotal = 0
    const filtered: FastoTask[] = []

    for (const task of allTasks) {
      if (matchesStatus(task, 'running')) nextCounts.running += 1
      if (matchesStatus(task, 'queued')) nextCounts.queued += 1
      if (matchesStatus(task, 'completed')) nextCounts.completed += 1
      if (matchesStatus(task, 'failed')) nextCounts.failed += 1
      if (
        task.status === 'running' ||
        task.status === 'preparing' ||
        task.status === 'queued' ||
        task.status === 'paused'
      ) {
        activeTotal += 1
      }
      if (matchesStatus(task, statusFilter) && (kindFilter === 'all' || task.kind === kindFilter)) {
        filtered.push(task)
      }
    }

    return { counts: nextCounts, activeCount: activeTotal, rows: filtered }
  }, [allTasks, statusFilter, kindFilter])

  const priorityLabel = (priority: TaskPriority): string =>
    priority === 3 ? 'High' : priority === 1 ? 'Low' : 'Normal'

  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-5 py-5 pb-8">
        <PageHeader
          eyebrow="Management"
          title="Task Manager"
          description="One queue, one scheduler, one progress model for every download and archive operation."
          meta={
            <StatusBadge tone={activeCount > 0 ? 'gold' : 'neutral'} dot pulse={activeCount > 0}>
              {activeCount} active
            </StatusBadge>
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            ariaLabel="Filter tasks by status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: 'All', count: counts.all },
              { value: 'running', label: 'Running', count: counts.running },
              { value: 'queued', label: 'Queued', count: counts.queued },
              { value: 'completed', label: 'Completed', count: counts.completed },
              { value: 'failed', label: 'Failed', count: counts.failed }
            ]}
          />
          <div className="flex items-center gap-1.5">
            <SectionLabel className="hidden sm:block">Operation</SectionLabel>
            <select
              aria-label="Filter tasks by operation type"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as KindFilter)}
              className="h-7 rounded-md border-[0.5px] border-border bg-[var(--bg-tertiary)] px-2 font-mono text-[11px] text-[var(--text-secondary)] outline-none focus-visible:border-ring"
            >
              <option value="all">All operations</option>
              <option value="download">Downloads</option>
              <option value="archive-extract">Extract</option>
              <option value="archive-create">Pack</option>
              <option value="archive-test">Verify</option>
            </select>
          </div>
        </div>

        {rows.length === 0 ? (
          <Panel bodyClassName="p-0">
            <EmptyState
              icon={<ActivityIcon />}
              title="No tasks in this view"
              description="Change the filters, or start a download or archive operation to populate the queue."
            />
          </Panel>
        ) : (
          <div className="flex flex-col gap-2">
            {rows.slice(0, visible).map((task) => {
              const badge = kindMeta(task)
              const Icon = badge.icon
              const pct = task.progress.percent ?? 0
              const needsPwd =
                task.status === 'failed' &&
                (task.error?.code === 'password_needed' || task.error?.code === 'wrong_password')
              const live = ['running', 'preparing', 'queued', 'paused'].includes(task.status)

              return (
                <div
                  key={task.id}
                  className="group rounded-xl border-[0.5px] border-border bg-card px-3.5 py-3 transition-colors hover:border-[var(--border-strong)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div
                        className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border-[0.5px] ${
                          task.kind === 'download'
                            ? 'border-[var(--color-wifi-border)] bg-[var(--color-wifi-bg)] text-[var(--color-wifi)]'
                            : 'border-[var(--gold-border)] bg-[var(--gold-bg)] text-[var(--gold)]'
                        }`}
                      >
                        <Icon className="size-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge tone={task.kind === 'download' ? 'steel' : 'gold'}>
                            {badge.label}
                          </StatusBadge>
                          <StatusBadge tone={statusTone(task.status)} dot={live} pulse>
                            {task.status}
                          </StatusBadge>
                          {task.parentTaskId && (
                            <StatusBadge tone="warning">auto-linked</StatusBadge>
                          )}
                          <span className="font-mono text-[10.5px] text-[var(--text-tertiary)]">
                            P{task.priority} · {priorityLabel(task.priority)}
                          </span>
                          {!live && (
                            <span className="font-mono text-[10.5px] text-[var(--text-tertiary)]">
                              {formatWhen(
                                task.timestamps.completedAt ?? task.timestamps.createdAt,
                                now
                              )}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (task.kind === 'download') {
                              setActiveTab('downloads')
                              setView({ name: 'download', id: task.downloadId })
                            }
                          }}
                          className="mt-1 block max-w-full truncate text-left text-[13px] font-semibold hover:text-[var(--gold)] hover:underline"
                        >
                          {task.title}
                        </button>

                        {task.destinationPath && (
                          <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                            {task.destinationPath}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                      {(task.status === 'queued' || task.status === 'paused') && (
                        <>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            title="Increase priority"
                            onClick={() =>
                              void window.fasto.setTaskPriority(
                                task.id,
                                Math.min(3, task.priority + 1) as TaskPriority
                              )
                            }
                          >
                            <ArrowUp className="size-3.5" />
                          </Button>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            title="Decrease priority"
                            onClick={() =>
                              void window.fasto.setTaskPriority(
                                task.id,
                                Math.max(1, task.priority - 1) as TaskPriority
                              )
                            }
                          >
                            <ArrowDown className="size-3.5" />
                          </Button>
                        </>
                      )}

                      {(task.status === 'running' ||
                        task.status === 'preparing' ||
                        task.status === 'queued') && (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => void window.fasto.pauseTask(task.id)}
                        >
                          <Pause className="size-3" />
                          Pause
                        </Button>
                      )}

                      {task.status === 'paused' && (
                        <Button
                          size="xs"
                          onClick={() =>
                            void window.fasto.resumeTask(task.id, passwords[task.id] || undefined)
                          }
                        >
                          <Play className="size-3" />
                          Resume
                        </Button>
                      )}

                      {task.kind === 'archive-extract' &&
                        (task.status === 'paused' || task.status === 'failed') && (
                          <Button
                            size="xs"
                            variant="outline"
                            title="Restore source archive cleanly and cancel pending extraction journal"
                            onClick={() =>
                              void window.fasto
                                .restoreArchive(task.archivePath, task.outputDir)
                                .then(() => window.fasto.cancelTask(task.id))
                            }
                          >
                            <RotateCcw className="size-3" />
                            Restore
                          </Button>
                        )}

                      {task.status === 'failed' && task.error?.recoverable !== false && (
                        <Button
                          size="xs"
                          onClick={() =>
                            void window.fasto.retryTask(task.id, passwords[task.id] || undefined)
                          }
                        >
                          <RotateCw className="size-3" />
                          Retry
                        </Button>
                      )}

                      {live && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => void window.fasto.cancelTask(task.id)}
                        >
                          <X className="size-3" />
                          Cancel
                        </Button>
                      )}

                      {task.status === 'completed' && task.destinationPath && (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => void window.fasto.revealPath(task.destinationPath!)}
                        >
                          <FolderOpen className="size-3" />
                          Reveal
                        </Button>
                      )}

                      {(task.status === 'completed' ||
                        task.status === 'failed' ||
                        task.status === 'cancelled') && (
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          title="Remove from list"
                          onClick={() => void window.fasto.removeTask(task.id)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Progress + live figures. */}
                  <div className="mt-2.5 flex items-center gap-3">
                    <ProgressBar
                      value={task.status === 'completed' ? 100 : pct}
                      height="h-1.5"
                      tone={
                        task.status === 'failed'
                          ? 'danger'
                          : task.kind === 'download'
                            ? 'success'
                            : 'gold'
                      }
                      dimmed={task.status === 'paused' || task.status === 'queued'}
                    />
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {task.progress.totalBytes
                        ? `${formatBytes(task.progress.processedBytes)} / ${formatBytes(task.progress.totalBytes)}`
                        : formatBytes(task.progress.processedBytes)}
                      {task.progress.speedBytesPerSec
                        ? ` · ${formatSpeed(task.progress.speedBytesPerSec)}`
                        : ''}
                      {task.progress.etaSeconds ? ` · ${formatEta(task.progress.etaSeconds)}` : ''}
                    </span>
                  </div>

                  {task.error && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-[var(--color-danger)]">
                      <span>{task.error.message}</span>
                      {needsPwd && (
                        <div className="flex items-center gap-1.5">
                          <Lock className="size-3.5" />
                          <Input
                            type="password"
                            value={passwords[task.id] ?? ''}
                            onChange={(e) =>
                              setPasswords((p) => ({ ...p, [task.id]: e.target.value }))
                            }
                            placeholder="Archive password"
                            className="h-7 w-48 font-mono text-[11.5px] text-foreground"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            {visible < rows.length && (
              <div className="flex justify-center pt-1">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setExpansion({ key: filterKey, count: visible + 50 })}
                >
                  Show more ({rows.length - visible} remaining)
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function ActivityIcon(): React.JSX.Element {
  return <Archive className="size-4" />
}
