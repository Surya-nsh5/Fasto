import type { DownloadState, FastoTask } from '@shared/types'
import {
  Archive,
  ArrowDownToLine,
  CheckCircle2,
  Clock3,
  Download,
  FolderArchive,
  HardDrive,
  Pause,
  Play,
  RotateCw,
  ShieldCheck,
  X
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useFormatSpeed } from '../hooks/useFormatSpeed'
import { useAppStore } from '../store/useAppStore'
import { formatBytes, formatEta, formatPercent, formatWhen } from '../utils/format'
import { EmptyState } from '../components/EmptyState'
import { PageHeader } from '../components/PageHeader'
import { Panel } from '../components/Panel'
import { ProgressBar } from '../components/ProgressBar'
import { StatCard } from '../components/StatCard'
import { StatusBadge, type BadgeTone } from '../components/StatusBadge'
import { Button } from '../components/ui/button'

function connectionsOf(download: DownloadState): number {
  switch (download.kind) {
    case 'http':
    case 'nzb':
      return download.streams.filter((stream) => stream.status === 'downloading').length
    case 'torrent':
      return download.peers.filter(
        (peer) => peer.status === 'connected' || peer.status === 'receiving'
      ).length
  }
}

function taskKindLabel(task: FastoTask): string {
  switch (task.kind) {
    case 'download':
      return 'DOWNLOAD'
    case 'archive-extract':
      return 'EXTRACT'
    case 'archive-create':
      return 'PACK'
    case 'archive-test':
      return 'VERIFY'
  }
}

function taskTone(status: FastoTask['status']): BadgeTone {
  switch (status) {
    case 'running':
    case 'completed':
      return 'success'
    case 'preparing':
      return 'warning'
    case 'paused':
      return 'gold'
    case 'failed':
      return 'danger'
    default:
      return 'neutral'
  }
}

/** One live operation: download or archive, same row, same controls. */
function OperationRow({ task }: { task: FastoTask }): React.JSX.Element {
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const setView = useAppStore((s) => s.setView)
  const formatSpeed = useFormatSpeed()
  const isDownload = task.kind === 'download'
  const Icon = isDownload ? Download : task.kind === 'archive-test' ? ShieldCheck : Archive
  const percent = task.status === 'completed' ? 100 : (task.progress.percent ?? 0)
  const live = ['running', 'preparing', 'queued', 'paused'].includes(task.status)

  const open = (): void => {
    if (task.kind === 'download') {
      setActiveTab('downloads')
      setView({ name: 'download', id: task.downloadId })
    } else {
      setActiveTab('tasks')
    }
  }

  const pauseResume = (): void => {
    if (task.status === 'paused') void window.fasto.resumeTask(task.id)
    else if (['running', 'preparing', 'queued'].includes(task.status))
      void window.fasto.pauseTask(task.id)
  }

  const details = [
    task.progress.totalBytes
      ? `${formatBytes(task.progress.processedBytes)} / ${formatBytes(task.progress.totalBytes)}`
      : formatBytes(task.progress.processedBytes),
    task.progress.speedBytesPerSec ? formatSpeed(task.progress.speedBytesPerSec) : null,
    task.progress.etaSeconds ? formatEta(task.progress.etaSeconds) : null
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="group flex items-center gap-3 rounded-lg border-[0.5px] border-border-subtle bg-background/40 px-3 py-2.5 transition-colors hover:border-border hover:bg-background/70">
      <div
        className={`flex size-8 shrink-0 items-center justify-center rounded-lg border-[0.5px] ${
          isDownload
            ? 'border-[var(--color-wifi-border)] bg-[var(--color-wifi-bg)] text-[var(--color-wifi)]'
            : 'border-[var(--gold-border)] bg-[var(--gold-bg)] text-[var(--gold)]'
        }`}
      >
        <Icon className="size-4" />
      </div>

      <button type="button" onClick={open} className="min-w-0 flex-1 text-left">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[13.5px] font-medium">{task.title}</span>
          <StatusBadge tone={isDownload ? 'steel' : 'gold'}>{taskKindLabel(task)}</StatusBadge>
          <StatusBadge tone={taskTone(task.status)} dot={task.status === 'running'} pulse>
            {task.status}
          </StatusBadge>
        </div>
        <div className="mt-1.5 flex items-center gap-2.5">
          <ProgressBar
            value={percent}
            height="h-1"
            tone={task.status === 'failed' ? 'danger' : isDownload ? 'success' : 'gold'}
            dimmed={task.status === 'queued' || task.status === 'paused'}
            className="max-w-[420px]"
          />
          <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
            {task.progress.totalBytes
              ? `${formatPercent(task.progress.processedBytes, task.progress.totalBytes)}%`
              : task.status}
          </span>
          <span className="hidden shrink-0 truncate font-mono text-[11px] text-[var(--text-tertiary)] tabular-nums sm:inline">
            {details}
          </span>
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
        {live && (
          <button
            type="button"
            aria-label={task.status === 'paused' ? 'Resume' : 'Pause'}
            title={task.status === 'paused' ? 'Resume' : 'Pause'}
            onClick={pauseResume}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            {task.status === 'paused' ? (
              <Play className="size-3.5" />
            ) : (
              <Pause className="size-3.5" />
            )}
          </button>
        )}
        {task.status === 'failed' && task.error?.recoverable !== false && (
          <button
            type="button"
            aria-label="Retry"
            title="Retry"
            onClick={() => void window.fasto.retryTask(task.id)}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <RotateCw className="size-3.5" />
          </button>
        )}
        {live && (
          <button
            type="button"
            aria-label="Cancel"
            title="Cancel"
            onClick={() => void window.fasto.cancelTask(task.id)}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--color-danger-bg)] hover:text-[var(--color-danger)]"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}

export function DashboardScreen(): React.JSX.Element {
  const downloads = Object.values(useAppStore((s) => s.downloads))
  const history = useAppStore((s) => s.history)
  const tasks = Object.values(useAppStore((s) => s.tasks))
  const taskHistory = useAppStore((s) => s.taskHistory)
  const storage = useAppStore((s) => s.storageOverview)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const openArchiveInTab = useAppStore((s) => s.openArchiveInTab)
  const formatSpeed = useFormatSpeed()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const activeDownloads = downloads.filter((d) => d.status === 'downloading')
  const queuedDownloads = downloads.filter((d) => d.status === 'queued')
  const pausedDownloads = downloads.filter((d) => d.status === 'paused')
  const totalSpeed = activeDownloads.reduce((sum, d) => sum + d.speedBytesPerSec, 0)
  const connections = activeDownloads.reduce((sum, d) => sum + connectionsOf(d), 0)

  const liveTasks = tasks
    .filter((t) => ['running', 'preparing', 'queued', 'paused'].includes(t.status))
    .sort((a, b) => {
      const rank = (t: FastoTask): number =>
        t.status === 'running' ? 0 : t.status === 'preparing' ? 1 : t.status === 'queued' ? 2 : 3
      return rank(a) - rank(b) || b.timestamps.createdAt - a.timestamps.createdAt
    })

  const completedArchives = taskHistory.filter(
    (t) => t.kind !== 'download' && t.status === 'completed'
  ).length
  const completedTotal = history.length + completedArchives
  const recentActivity = taskHistory.slice(0, 6)

  const storageUsed =
    storage?.downloadsTotalBytes != null && storage.downloadsFreeBytes != null
      ? storage.downloadsTotalBytes - storage.downloadsFreeBytes
      : null

  const handleOpenArchivePicker = async (): Promise<void> => {
    const file = await window.fasto.chooseArchiveFile()
    if (file) openArchiveInTab(file)
  }

  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-5 py-5 pb-8">
        <PageHeader
          eyebrow="Overview"
          title="Dashboard"
          description="Everything running right now, and what just finished."
          actions={
            <Button size="sm" variant="outline" onClick={() => void handleOpenArchivePicker()}>
              <FolderArchive className="size-3.5" />
              Open archive
            </Button>
          }
        />

        {/* Four figures, all from live state. */}
        <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
          <StatCard
            label="Active Downloads"
            value={activeDownloads.length}
            icon={<Download className="size-4" />}
            note={`${queuedDownloads.length} queued · ${pausedDownloads.length} paused`}
            accent={activeDownloads.length > 0}
          />
          <StatCard
            label="Download Speed"
            value={formatSpeed(totalSpeed)}
            icon={<ArrowDownToLine className="size-4" />}
            note={`${connections} active connection${connections === 1 ? '' : 's'}`}
          />
          <StatCard
            label="Completed"
            value={completedTotal}
            icon={<CheckCircle2 className="size-4" />}
            note={`${history.length} downloads · ${completedArchives} archives`}
          />
          <StatCard
            label="Storage Usage"
            value={storageUsed != null ? formatBytes(storageUsed) : '—'}
            icon={<HardDrive className="size-4" />}
            note={
              storage?.downloadsFreeBytes != null
                ? `${formatBytes(storage.downloadsFreeBytes)} free on downloads drive`
                : 'Reading storage…'
            }
            onClick={() => setActiveTab('storage')}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Panel
            title="Active Tasks"
            actions={
              <button
                type="button"
                onClick={() => setActiveTab('tasks')}
                className="text-[12px] text-muted-foreground hover:text-foreground"
              >
                View all
              </button>
            }
            bodyClassName="p-3"
          >
            {liveTasks.length === 0 ? (
              <EmptyState
                compact
                icon={<Archive className="size-4" />}
                title="Nothing running"
                description="Downloads and archive operations appear here as soon as they start."
              />
            ) : (
              <div className="flex flex-col gap-1.5">
                {liveTasks.slice(0, 6).map((task) => (
                  <OperationRow key={task.id} task={task} />
                ))}
              </div>
            )}
          </Panel>

          <Panel
            title="Recent Activity"
            actions={
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className="text-[12px] text-muted-foreground hover:text-foreground"
              >
                History
              </button>
            }
            bodyClassName="p-0"
          >
            {recentActivity.length === 0 ? (
              <EmptyState
                compact
                icon={<Clock3 className="size-4" />}
                title="No activity yet"
                description="Finished downloads, created archives and extracted files land here."
              />
            ) : (
              <div className="divide-y divide-border-subtle">
                {recentActivity.map((item) => {
                  const Icon =
                    item.kind === 'download'
                      ? Download
                      : item.kind === 'archive-test'
                        ? ShieldCheck
                        : Archive
                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-2.5 px-4 py-[10px] transition-colors hover:bg-background/50"
                    >
                      <Icon className="size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium">{item.title}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                          <span>{taskKindLabel(item)}</span>
                          {item.progress.totalBytes ? (
                            <>
                              <span className="opacity-40">·</span>
                              <span>{formatBytes(item.progress.totalBytes)}</span>
                            </>
                          ) : null}
                          <span className="opacity-40">·</span>
                          <span>
                            {formatWhen(
                              item.timestamps.completedAt ?? item.timestamps.createdAt,
                              now
                            )}
                          </span>
                        </div>
                      </div>
                      <StatusBadge tone={taskTone(item.status)}>{item.status}</StatusBadge>
                    </div>
                  )
                })}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}
