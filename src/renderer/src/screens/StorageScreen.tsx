import { Database, FileText, FolderOpen, HardDrive, RefreshCw, Trash2, Archive } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { Panel, SectionLabel } from '../components/Panel'
import { ProgressBar } from '../components/ProgressBar'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/button'
import { useAppStore } from '../store/useAppStore'
import { formatBytes } from '../utils/format'

function LocationCard({
  label,
  path,
  detail,
  percent,
  icon,
  actions
}: {
  label: string
  path: string
  detail?: React.ReactNode
  percent?: number
  icon: React.ReactNode
  actions?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="min-w-0 rounded-lg border-[0.5px] border-border bg-background/40 p-3">
      <div className="flex items-center gap-2">
        <span className="text-[var(--gold)]">{icon}</span>
        <SectionLabel>{label}</SectionLabel>
        <div className="flex-1" />
        {actions}
      </div>
      <div className="mt-1.5 truncate font-mono text-[11px]" title={path}>
        {path || '—'}
      </div>
      {percent !== undefined && <ProgressBar value={percent} height="h-1" className="mt-2" />}
      {detail && (
        <div className="mt-1 font-mono text-[10.5px] text-[var(--text-tertiary)] tabular-nums">
          {detail}
        </div>
      )}
    </div>
  )
}

export function StorageScreen(): React.JSX.Element {
  const storage = useAppStore((s) => s.storageOverview)
  const refresh = useAppStore((s) => s.refreshStorageOverview)
  const [notice, setNotice] = useState<string | null>(null)
  const [cleaning, setCleaning] = useState(false)

  useEffect(() => {
    void refresh()
  }, [refresh])

  const cleanTemp = async (): Promise<void> => {
    setCleaning(true)
    try {
      const freed = await window.fasto.cleanupTempStorage()
      setNotice(`Cleaned ${formatBytes(freed)} of unused temporary workspace files.`)
      await refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setCleaning(false)
    }
  }

  const downloadsUsed =
    storage?.downloadsTotalBytes != null && storage.downloadsFreeBytes != null
      ? storage.downloadsTotalBytes - storage.downloadsFreeBytes
      : null
  const archiveUsed =
    storage?.archiveTotalBytes != null && storage.archiveFreeBytes != null
      ? storage.archiveTotalBytes - storage.archiveFreeBytes
      : null
  const workspaceFootprint = storage ? storage.tempSizeBytes + storage.logSizeBytes : null

  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-5 py-5 pb-8">
        <PageHeader
          eyebrow="Management"
          title="Storage"
          description="Where FASTO keeps downloads, extracted archives, temporary workspaces and diagnostics."
          actions={
            <>
              <Button size="sm" variant="outline" onClick={() => void refresh()}>
                <RefreshCw className="size-3.5" />
                Refresh
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={cleaning}
                onClick={() => void cleanTemp()}
              >
                <Trash2 className="size-3.5" />
                {cleaning ? 'Cleaning…' : 'Clean temp'}
              </Button>
            </>
          }
          meta={
            <StatusBadge tone="gold" dot>
              {workspaceFootprint != null
                ? `${formatBytes(workspaceFootprint)} workspace`
                : 'reading'}
            </StatusBadge>
          }
        />

        {notice && (
          <div className="rounded-lg border-[0.5px] border-[var(--color-wifi-border)] bg-[var(--color-wifi-bg)] px-3.5 py-2 text-[12px]">
            {notice}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Panel
            title="Download Storage"
            icon={<HardDrive className="size-3.5 text-[var(--gold)]" />}
          >
            <LocationCard
              label="Downloads drive"
              path={storage?.downloadsDir ?? ''}
              icon={<HardDrive className="size-3.5" />}
              percent={
                storage?.downloadsTotalBytes && downloadsUsed != null
                  ? (downloadsUsed / storage.downloadsTotalBytes) * 100
                  : undefined
              }
              detail={
                storage
                  ? [
                      downloadsUsed != null ? `${formatBytes(downloadsUsed)} used` : null,
                      storage.downloadsFreeBytes != null
                        ? `${formatBytes(storage.downloadsFreeBytes)} free`
                        : null,
                      storage.downloadsTotalBytes != null
                        ? `of ${formatBytes(storage.downloadsTotalBytes)}`
                        : null
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Reading…'
              }
              actions={
                storage && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    title="Open folder"
                    onClick={() => void window.fasto.openPath(storage.downloadsDir)}
                  >
                    <FolderOpen className="size-3" />
                  </Button>
                )
              }
            />
          </Panel>

          <Panel title="Archive Storage" icon={<Archive className="size-3.5 text-[var(--gold)]" />}>
            <LocationCard
              label="Archive output drive"
              path={storage?.archiveOutputDir ?? ''}
              icon={<Archive className="size-3.5" />}
              percent={
                storage?.archiveTotalBytes && archiveUsed != null
                  ? (archiveUsed / storage.archiveTotalBytes) * 100
                  : undefined
              }
              detail={
                storage
                  ? [
                      archiveUsed != null ? `${formatBytes(archiveUsed)} used` : null,
                      storage.archiveFreeBytes != null
                        ? `${formatBytes(storage.archiveFreeBytes)} free`
                        : null,
                      storage.archiveTotalBytes != null
                        ? `of ${formatBytes(storage.archiveTotalBytes)}`
                        : null
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Reading…'
              }
              actions={
                storage && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    title="Open folder"
                    onClick={() => void window.fasto.openPath(storage.archiveOutputDir)}
                  >
                    <FolderOpen className="size-3" />
                  </Button>
                )
              }
            />
          </Panel>

          <Panel title="Workspace" icon={<FolderOpen className="size-3.5 text-[var(--gold)]" />}>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <LocationCard
                label="Temporary workspace"
                path={storage?.tempDir ?? ''}
                icon={<FileText className="size-3.5" />}
                detail={storage ? `${formatBytes(storage.tempSizeBytes)} in use` : 'Reading…'}
                actions={
                  storage && (
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      title="Open folder"
                      onClick={() => void window.fasto.openPath(storage.tempDir)}
                    >
                      <FolderOpen className="size-3" />
                    </Button>
                  )
                }
              />
              <LocationCard
                label="Logs"
                path={storage?.logsDir ?? ''}
                icon={<FileText className="size-3.5" />}
                detail={storage ? `${formatBytes(storage.logSizeBytes)} on disk` : 'Reading…'}
                actions={
                  storage && (
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      title="Open folder"
                      onClick={() => void window.fasto.openPath(storage.logsDir)}
                    >
                      <FolderOpen className="size-3" />
                    </Button>
                  )
                }
              />
            </div>
          </Panel>

          <Panel title="Task Ledger" icon={<Database className="size-3.5 text-[var(--gold)]" />}>
            <LocationCard
              label="Task database"
              path={storage?.taskDbDir ?? ''}
              icon={<Database className="size-3.5" />}
              detail="Persistent queue and history for downloads and archive operations."
              actions={
                storage && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    title="Open folder"
                    onClick={() => void window.fasto.openPath(storage.taskDbDir)}
                  >
                    <FolderOpen className="size-3" />
                  </Button>
                )
              }
            />
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              Temp workspaces belong to running tasks. Clean temp removes only leftovers from
              interrupted or finished operations, never a live one.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  )
}
