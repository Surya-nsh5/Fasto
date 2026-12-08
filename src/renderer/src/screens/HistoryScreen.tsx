import type { FastoTask } from '@shared/types'
import {
  Archive,
  CheckCircle2,
  Download,
  FolderOpen,
  Search,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  XCircle
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { EmptyState } from '../components/EmptyState'
import { PageHeader } from '../components/PageHeader'
import { Panel, SectionLabel } from '../components/Panel'
import { SegmentedControl } from '../components/SegmentedControl'
import { StatusBadge, type BadgeTone } from '../components/StatusBadge'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { useAppStore } from '../store/useAppStore'
import { formatBytes, formatWhen } from '../utils/format'

function statusTone(status: FastoTask['status']): BadgeTone {
  switch (status) {
    case 'completed':
      return 'success'
    case 'failed':
      return 'danger'
    case 'cancelled':
      return 'neutral'
    case 'paused':
      return 'gold'
    case 'running':
    case 'preparing':
      return 'warning'
    default:
      return 'neutral'
  }
}

function kindLabel(task: FastoTask): string {
  switch (task.kind) {
    case 'download':
      return task.downloadKind.toUpperCase()
    case 'archive-extract':
      return 'EXTRACT'
    case 'archive-create':
      return 'PACK'
    case 'archive-test':
      return 'VERIFY'
  }
}

const ROW_GRID =
  'grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 lg:grid-cols-[28px_minmax(0,1fr)_84px_132px_auto]'

export function HistoryScreen(): React.JSX.Element {
  const taskHistory = useAppStore((s) => s.taskHistory)
  const openArchiveInTab = useAppStore((s) => s.openArchiveInTab)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const kindFilter = useAppStore((s) => s.historyKindFilter)
  const setKindFilter = useAppStore((s) => s.setHistoryKindFilter)

  const [query, setQuery] = useState('')
  const filterKey = `${query}\u0000${kindFilter}`
  // How far the current filter's list has been expanded; a different filter starts fresh at 60
  // without an effect writing state back.
  const [expansion, setExpansion] = useState(() => ({ key: filterKey, count: 60 }))
  const visible = expansion.key === filterKey ? expansion.count : 60
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return taskHistory.filter((item) => {
      if (kindFilter === 'download' && item.kind !== 'download') return false
      if (kindFilter === 'archive' && item.kind === 'download') return false
      if (!q) return true
      return (
        item.title.toLowerCase().includes(q) ||
        (item.destinationPath?.toLowerCase().includes(q) ?? false)
      )
    })
  }, [kindFilter, query, taskHistory])

  const completed = filtered.filter((item) => item.status === 'completed').length
  const failed = filtered.filter((item) => item.status === 'failed').length
  const cancelled = filtered.filter((item) => item.status === 'cancelled').length

  const handleExtractFromHistory = async (item: FastoTask): Promise<void> => {
    if (item.kind !== 'download' || !item.destinationPath) return
    await window.fasto.extractArchive({
      archivePath: item.detectedArchive?.primaryPath || item.destinationPath
    })
    setActiveTab('tasks')
  }

  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-5 py-5 pb-8">
        <PageHeader
          eyebrow="Management"
          title="History"
          description="Completed, failed and cancelled downloads and archive operations, kept by the task ledger."
          actions={
            taskHistory.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void window.fasto.clearTaskHistory()
                  void window.fasto.clearHistory()
                }}
              >
                <Trash2 className="size-3.5" />
                Clear history
              </Button>
            )
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-[240px] flex-1 items-center gap-2">
            <div className="relative w-full max-w-[420px]">
              <Search className="pointer-events-none absolute top-2.5 left-3 size-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search history by filename or path…"
                className="h-8 pl-8 text-[12.5px]"
              />
            </div>
            <SegmentedControl
              ariaLabel="Filter history by kind"
              value={kindFilter}
              onChange={setKindFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'download', label: 'Downloads' },
                { value: 'archive', label: 'Archives' }
              ]}
            />
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] text-muted-foreground tabular-nums">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="size-3 text-[var(--color-success)]" /> {completed}
            </span>
            <span className="flex items-center gap-1">
              <TriangleAlert className="size-3 text-[var(--color-danger)]" /> {failed}
            </span>
            <span className="flex items-center gap-1">
              <XCircle className="size-3" /> {cancelled}
            </span>
          </div>
        </div>

        {filtered.length === 0 ? (
          <Panel bodyClassName="p-0">
            <EmptyState
              title="No matching history records"
              description="Finished and failed operations are recorded here as they happen."
              actions={
                (query || kindFilter !== 'all') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setQuery('')
                      setKindFilter('all')
                    }}
                  >
                    Clear filters
                  </Button>
                )
              }
            />
          </Panel>
        ) : (
          <Panel bodyClassName="p-0">
            <div
              className={`${ROW_GRID} border-b-[0.5px] border-border px-4 py-2 font-mono text-[10px] tracking-[0.1em] text-[var(--text-tertiary)] uppercase`}
            >
              <span />
              <span>Task</span>
              <span className="hidden text-right lg:block">Size</span>
              <span className="hidden text-right lg:block">When</span>
              <span className="text-right">Actions</span>
            </div>
            <div className="divide-y divide-border-subtle">
              {filtered.slice(0, visible).map((item) => {
                const Icon =
                  item.kind === 'download'
                    ? Download
                    : item.kind === 'archive-test'
                      ? ShieldCheck
                      : Archive
                const isDetectedArchive =
                  item.kind === 'download' &&
                  item.status === 'completed' &&
                  item.detectedArchive?.isArchive &&
                  item.destinationPath

                return (
                  <div
                    key={item.id}
                    className={`${ROW_GRID} px-4 py-2.5 transition-colors hover:bg-background/40`}
                  >
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-md border-[0.5px] border-border bg-background/50 text-muted-foreground">
                      <Icon className="size-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13px] font-medium">{item.title}</span>
                        <StatusBadge tone={statusTone(item.status)}>{item.status}</StatusBadge>
                        <StatusBadge tone={item.kind === 'download' ? 'steel' : 'gold'}>
                          {kindLabel(item)}
                        </StatusBadge>
                        {isDetectedArchive && (
                          <StatusBadge tone="gold">
                            {item.detectedArchive?.format} archive
                          </StatusBadge>
                        )}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                        {item.destinationPath || 'No destination recorded'}
                        {item.error ? ` · ${item.error.message}` : ''}
                      </div>
                      <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground tabular-nums lg:hidden">
                        {[
                          item.progress.totalBytes ? formatBytes(item.progress.totalBytes) : null,
                          formatWhen(item.timestamps.completedAt ?? item.timestamps.createdAt, now)
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <span className="hidden text-right font-mono text-[11px] text-muted-foreground tabular-nums lg:block">
                      {item.progress.totalBytes ? formatBytes(item.progress.totalBytes) : '—'}
                    </span>
                    <span className="hidden text-right font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums lg:block">
                      {formatWhen(item.timestamps.completedAt ?? item.timestamps.createdAt, now)}
                    </span>
                    <div className="flex min-w-0 items-center justify-end gap-1">
                      {isDetectedArchive && (
                        <>
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => void handleExtractFromHistory(item)}
                          >
                            Extract
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() =>
                              openArchiveInTab(
                                item.detectedArchive?.primaryPath || item.destinationPath!
                              )
                            }
                          >
                            Browse
                          </Button>
                        </>
                      )}
                      {item.destinationPath && item.status === 'completed' && (
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          title="Reveal in file manager"
                          onClick={() => void window.fasto.revealPath(item.destinationPath!)}
                        >
                          <FolderOpen className="size-3.5" />
                        </Button>
                      )}
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        title="Remove from history"
                        onClick={() => void window.fasto.removeTask(item.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="flex items-center justify-between border-t-[0.5px] border-border px-4 py-2">
              <SectionLabel>Ledger</SectionLabel>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                  {Math.min(visible, filtered.length)} of {filtered.length} records
                </span>
                {visible < filtered.length && (
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => setExpansion({ key: filterKey, count: visible + 60 })}
                  >
                    Show more
                  </Button>
                )}
              </div>
            </div>
          </Panel>
        )}
      </div>
    </div>
  )
}
