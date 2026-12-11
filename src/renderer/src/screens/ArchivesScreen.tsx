import type { ArchiveExistingMode, ArchiveInspection } from '@shared/types'
import { describeError } from '@shared/errors'
import {
  Archive,
  CheckSquare,
  ChevronDown,
  FileArchive,
  FilePlus2,
  Folder,
  FolderOpen,
  HardDrive,
  Lock,
  PackagePlus,
  Pause,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Trash2,
  X
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { EmptyState } from '../components/EmptyState'
import { PageHeader } from '../components/PageHeader'
import { Panel, SectionLabel } from '../components/Panel'
import { SegmentedControl } from '../components/SegmentedControl'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Switch } from '../components/ui/switch'
import { useAppStore } from '../store/useAppStore'
import { fileExtensionBadge, fileNameFromPath, formatBytes } from '../utils/format'

const selectClass =
  'h-8 w-full rounded-[7px] border border-input bg-background px-2.5 text-[12.5px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30'

function formatModified(ms?: number | null): string {
  if (!ms) return '—'
  return new Date(ms).toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

export function ArchivesScreen(): React.JSX.Element {
  const selectedArchivePath = useAppStore((s) => s.selectedArchivePath)
  const setSelectedArchivePath = useAppStore((s) => s.setSelectedArchivePath)
  const defaultOutputBase = useAppStore((s) => s.archiveOutputDir)
  const defaultKeepArchive = useAppStore((s) => s.keepArchiveAfterExtract)
  const defaultVerifyFirst = useAppStore((s) => s.verifyArchiveBeforeExtract)
  const defaultExistingMode = useAppStore((s) => s.archiveExistingMode)
  const defaultCompressionLevel = useAppStore((s) => s.defaultCompressionLevel)
  const archiveKeepFreeBytes = useAppStore((s) => s.archiveKeepFreeBytes)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const mode = useAppStore((s) => s.archiveMode)
  const setMode = useAppStore((s) => s.setArchiveMode)
  const tasksMap = useAppStore((s) => s.tasks)

  const [archivePath, setArchivePath] = useState<string>(selectedArchivePath ?? '')
  const [password, setPassword] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)
  const [inspection, setInspection] = useState<ArchiveInspection | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const [outputDir, setOutputDir] = useState('')
  const [keepArchive, setKeepArchive] = useState(defaultKeepArchive)
  const [verifyFirst, setVerifyFirst] = useState(defaultVerifyFirst)
  const [existingMode, setExistingMode] = useState<ArchiveExistingMode>(defaultExistingMode)
  const [entryFilter, setEntryFilter] = useState('')
  const [selectedEntries, setSelectedEntries] = useState<Set<string>>(new Set())
  const [advancedOpen, setAdvancedOpen] = useState(false)

  // Create archive state
  const [packSources, setPackSources] = useState<string[]>([])
  const [packOutputPath, setPackOutputPath] = useState('')
  const [compressionLevel, setCompressionLevel] = useState(defaultCompressionLevel)
  const [creating, setCreating] = useState(false)

  const inspect = useCallback(
    async (path: string, pwd?: string): Promise<void> => {
      if (!path.trim()) return
      setLoading(true)
      setError(null)
      setStatusMessage(null)
      try {
        const res = await window.fasto.inspectArchive(path, {
          password: pwd || undefined,
          outputDir: outputDir || undefined,
          keepArchive,
          keepFreeBytes: archiveKeepFreeBytes
        })
        setInspection(res)
        setNeedsPassword(false)
        setSelectedEntries(new Set())
        if (!outputDir) {
          setOutputDir(res.defaultOutputDir || defaultOutputBase)
        }
      } catch (err) {
        const msg = describeError(err)
        if (/password/i.test(msg)) {
          setNeedsPassword(true)
        }
        setInspection(null)
        setError(msg)
      } finally {
        setLoading(false)
      }
    },
    [archiveKeepFreeBytes, defaultOutputBase, keepArchive, outputDir]
  )

  useEffect(() => {
    if (!selectedArchivePath) return
    const target = selectedArchivePath
    let cancelled = false
    void Promise.resolve().then(() => {
      if (cancelled) return
      setMode('extract')
      setArchivePath(target)
      setOutputDir('')
      setSelectedArchivePath(null)
      void inspect(target)
    })
    return () => {
      cancelled = true
    }
  }, [inspect, selectedArchivePath, setSelectedArchivePath, setMode])

  const filteredEntries = useMemo(() => {
    if (!inspection) return []
    const q = entryFilter.trim().toLowerCase()
    if (!q) return inspection.entries
    return inspection.entries.filter((e) => e.path.toLowerCase().includes(q))
  }, [entryFilter, inspection])

  const handleOpenPicker = async (): Promise<void> => {
    const file = await window.fasto.chooseArchiveFile()
    if (!file) return
    setArchivePath(file)
    setOutputDir('')
    setPassword('')
    await inspect(file)
  }

  const handleChooseOutput = async (): Promise<void> => {
    const chosen = await window.fasto.chooseDestinationFolder(outputDir || defaultOutputBase)
    if (chosen) setOutputDir(chosen)
  }

  const handleToggleEntry = (path: string): void => {
    setSelectedEntries((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const handleStartExtract = async (): Promise<void> => {
    if (!archivePath) return
    setError(null)
    setStatusMessage(null)
    try {
      const selectedPaths = selectedEntries.size > 0 ? [...selectedEntries] : undefined
      await window.fasto.extractArchive({
        archivePath,
        outputDir: outputDir || undefined,
        password: password || undefined,
        keepArchive: selectedPaths ? true : keepArchive,
        verifyFirst,
        existingMode,
        selectedPaths,
        keepFreeBytes: archiveKeepFreeBytes
      })
      setActiveTab('tasks')
    } catch (err) {
      setError(describeError(err))
    }
  }

  const handleTestIntegrity = async (): Promise<void> => {
    if (!archivePath) return
    setError(null)
    try {
      await window.fasto.testArchive({
        archivePath,
        password: password || undefined
      })
      setActiveTab('tasks')
    } catch (err) {
      setError(describeError(err))
    }
  }

  const matchingExtractTask = useMemo(() => {
    const target = (inspection?.primaryPath || archivePath).toLowerCase()
    if (!target) return null
    for (const task of Object.values(tasksMap)) {
      if (
        task.kind === 'archive-extract' &&
        task.archivePath.toLowerCase() === target &&
        (task.status === 'queued' ||
          task.status === 'preparing' ||
          task.status === 'running' ||
          task.status === 'paused' ||
          task.status === 'failed')
      ) {
        return task
      }
    }
    return null
  }, [tasksMap, inspection?.primaryPath, archivePath])

  const handleRestore = async (): Promise<void> => {
    if (!archivePath) return
    setError(null)
    try {
      const res = await window.fasto.restoreArchive(archivePath, outputDir || undefined)
      if (matchingExtractTask) {
        await window.fasto.cancelTask(matchingExtractTask.id)
      }
      setStatusMessage(
        `Restored ${res.entriesRestored} remaining entries in ${res.archivePath} (${res.format}).`
      )
      await inspect(archivePath, password)
    } catch (err) {
      setError(describeError(err))
    }
  }

  const handleAddPackSources = async (kind: 'files' | 'folder'): Promise<void> => {
    const chosen = await window.fasto.choosePackSources(kind)
    if (chosen.length === 0) return
    const next = [...new Set([...packSources, ...chosen])]
    setPackSources(next)
    if (!packOutputPath && next[0]) {
      setPackOutputPath(`${next[0]}.zip`)
    }
  }

  const handleChoosePackOutput = async (): Promise<void> => {
    const chosen = await window.fasto.chooseSaveArchivePath(packOutputPath || undefined)
    if (chosen) setPackOutputPath(chosen)
  }

  const handleCreateArchive = async (): Promise<void> => {
    if (packSources.length === 0 || !packOutputPath.trim()) return
    setCreating(true)
    setError(null)
    try {
      await window.fasto.createArchive({
        sourcePaths: packSources,
        outputPath: packOutputPath.trim(),
        compressionLevel,
        keepFreeBytes: archiveKeepFreeBytes
      })
      setActiveTab('tasks')
    } catch (err) {
      setError(describeError(err))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div
      className="h-full overflow-y-auto bg-background"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        e.preventDefault()
        const file = e.dataTransfer.files[0]
        if (!file) return
        const path = window.fasto.pathForFile(file)
        if (!path) return
        setMode('extract')
        setArchivePath(path)
        setOutputDir('')
        void inspect(path)
      }}
    >
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-5 py-5 pb-8">
        <PageHeader
          eyebrow="Archives"
          title="Archive Workspace"
          description="Browse, verify, selectively extract, restore, or pack ZIP / 7z / RAR / TAR archives."
          actions={
            <SegmentedControl
              ariaLabel="Archive mode"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'extract', label: 'Browse & Extract', icon: FolderOpen },
                { value: 'create', label: 'Create Archive', icon: PackagePlus }
              ]}
            />
          }
        />

        {error && (
          <div className="flex items-start gap-2 rounded-lg border-[0.5px] border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-[12.5px] text-[var(--color-danger)]">
            <X className="mt-0.5 size-3.5 shrink-0" />
            <span className="min-w-0 flex-1">{error}</span>
          </div>
        )}
        {statusMessage && (
          <div className="flex items-start gap-2 rounded-lg border-[0.5px] border-[var(--color-wifi-border)] bg-[var(--color-wifi-bg)] px-3.5 py-2.5 text-[12.5px] text-foreground">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[var(--color-wifi)]" />
            <span className="min-w-0 flex-1">{statusMessage}</span>
          </div>
        )}

        {mode === 'extract' ? (
          <>
            {/* Open archive bar. */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border-[0.5px] border-border bg-card p-3">
              <Button size="sm" onClick={() => void handleOpenPicker()}>
                <FolderOpen className="size-3.5" />
                Open Archive
              </Button>
              <Input
                value={archivePath}
                onChange={(e) => setArchivePath(e.target.value)}
                placeholder="Drop an archive here or paste a path (.zip, .7z, .rar, .tar.gz, .tar.xz, .tar.zst)…"
                className="h-8 min-w-[240px] flex-1 font-mono text-[12px]"
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!archivePath.trim() || loading}
                onClick={() => void inspect(archivePath, password)}
              >
                {loading ? 'Inspecting…' : 'Inspect'}
              </Button>
            </div>

            {(needsPassword || inspection?.encrypted) && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border-[0.5px] border-[var(--gold-border)] bg-[var(--gold-bg)] p-3">
                <Lock className="size-4 text-[var(--gold)]" />
                <span className="text-[12.5px] font-medium">Archive password</span>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password to unlock or extract"
                  className="h-8 w-64 font-mono text-[12px]"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void inspect(archivePath, password)}
                >
                  Unlock
                </Button>
              </div>
            )}

            {inspection ? (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
                {/* Entry browser. */}
                <Panel
                  className="min-h-[420px]"
                  bodyClassName="flex min-h-0 flex-col p-0"
                  title={
                    <span className="flex items-center gap-2">
                      <FileArchive className="size-3.5 text-[var(--gold)]" />
                      <span className="font-mono text-[11px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                        {inspection.format}
                      </span>
                      <span>
                        {inspection.entryCount} entries · {formatBytes(inspection.outputSizeBytes)}
                      </span>
                      {inspection.isSplit && <StatusBadge tone="neutral">split</StatusBadge>}
                      {inspection.encrypted && (
                        <StatusBadge tone="gold">
                          <Lock className="size-2.5" /> encrypted
                        </StatusBadge>
                      )}
                    </span>
                  }
                  actions={
                    <div className="flex items-center gap-1.5">
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
                        <Input
                          value={entryFilter}
                          onChange={(e) => setEntryFilter(e.target.value)}
                          placeholder="Filter files…"
                          className="h-7 w-40 pl-8 text-[12px]"
                        />
                      </div>
                      {selectedEntries.size > 0 && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => setSelectedEntries(new Set())}
                        >
                          Clear ({selectedEntries.size})
                        </Button>
                      )}
                    </div>
                  }
                >
                  {/* Column header. */}
                  <div className="flex items-center gap-3 border-b-[0.5px] border-border px-4 py-1.5 font-mono text-[8.5px] tracking-[0.14em] text-[var(--text-tertiary)] uppercase">
                    <span className="w-3.5 shrink-0" />
                    <span className="w-3.5 shrink-0" />
                    <span className="min-w-0 flex-1">Name</span>
                    <span className="w-12 shrink-0 text-right">Type</span>
                    <span className="w-20 shrink-0 text-right">Size</span>
                    <span className="hidden w-24 shrink-0 text-right sm:block">Modified</span>
                  </div>
                  <div className="min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto">
                    {filteredEntries.slice(0, 500).map((entry) => {
                      const checked = selectedEntries.has(entry.path)
                      return (
                        <div
                          key={entry.path}
                          onClick={() => handleToggleEntry(entry.path)}
                          className="flex items-center gap-3 px-4 py-[7px] transition-colors hover:bg-background/60"
                        >
                          <span className="flex w-3.5 shrink-0 items-center justify-center">
                            {checked ? (
                              <CheckSquare className="size-3.5 text-[var(--gold)]" />
                            ) : (
                              <Square className="size-3.5 text-[var(--text-tertiary)]" />
                            )}
                          </span>
                          {entry.kind === 'directory' ? (
                            <Folder className="size-3.5 shrink-0 text-[var(--gold-dim)]" />
                          ) : (
                            <Archive className="size-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
                            {entry.path}
                          </span>
                          {entry.encrypted && (
                            <Lock className="size-3 shrink-0 text-[var(--gold)]" />
                          )}
                          <StatusBadge tone="neutral" className="w-12 justify-center">
                            {entry.kind === 'directory' ? 'DIR' : fileExtensionBadge(entry.path)}
                          </StatusBadge>
                          <span className="w-20 shrink-0 text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                            {entry.kind === 'directory' ? 'Folder' : formatBytes(entry.sizeBytes)}
                          </span>
                          <span className="hidden w-24 shrink-0 text-right font-mono text-[11px] text-muted-foreground tabular-nums sm:block">
                            {formatModified(entry.modifiedAtMs)}
                          </span>
                        </div>
                      )
                    })}
                    {filteredEntries.length === 0 && (
                      <EmptyState
                        compact
                        title={
                          entryFilter ? 'No entries match the filter' : 'This archive is empty'
                        }
                      />
                    )}
                    {filteredEntries.length > 500 && (
                      <div className="px-4 py-2 text-center font-mono text-[11px] text-muted-foreground">
                        Showing first 500 of {filteredEntries.length} matching entries
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between border-t-[0.5px] border-border px-4 py-2 font-mono text-[10.5px] text-muted-foreground">
                    <span>
                      {selectedEntries.size > 0
                        ? `${selectedEntries.size} selected · extraction keeps the archive`
                        : `${filteredEntries.length} shown`}
                    </span>
                    <span className="tabular-nums">
                      {formatBytes(
                        filteredEntries
                          .filter((entry) => selectedEntries.has(entry.path))
                          .reduce((sum, entry) => sum + entry.sizeBytes, 0)
                      )}{' '}
                      selected
                    </span>
                  </div>
                </Panel>

                {/* Extraction controls. */}
                <Panel
                  title="Extraction Options"
                  icon={<HardDrive className="size-3.5 text-[var(--gold)]" />}
                >
                  <div className="flex flex-col gap-3.5">
                    <div>
                      <SectionLabel>Destination folder</SectionLabel>
                      <div className="mt-1 flex gap-1.5">
                        <Input
                          value={outputDir}
                          onChange={(e) => setOutputDir(e.target.value)}
                          className="h-8 flex-1 font-mono text-[12.5px]"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleChooseOutput()}
                        >
                          Browse
                        </Button>
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-lg border-[0.5px] border-border">
                      <button
                        type="button"
                        aria-expanded={advancedOpen}
                        onClick={() => setAdvancedOpen((open) => !open)}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] transition-colors hover:bg-secondary/40"
                      >
                        <SlidersHorizontal className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="font-medium">Advanced options</span>
                        <ChevronDown
                          className={`ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
                        />
                      </button>
                      {advancedOpen && (
                        <div className="flex flex-col gap-3 border-t-[0.5px] border-border p-3">
                          <div>
                            <SectionLabel>Existing file conflicts</SectionLabel>
                            <select
                              value={existingMode}
                              onChange={(e) =>
                                setExistingMode(e.target.value as ArchiveExistingMode)
                              }
                              className={`mt-1 ${selectClass}`}
                            >
                              <option value="fail">Stop on existing files</option>
                              <option value="rename">Keep both (rename new)</option>
                              <option value="skip">Skip existing files</option>
                              <option value="replace">Replace existing files</option>
                            </select>
                          </div>

                          <label className="flex items-center justify-between gap-3 text-[13px]">
                            <span>Verify integrity first</span>
                            <Switch checked={verifyFirst} onCheckedChange={setVerifyFirst} />
                          </label>

                          <label className="flex items-center justify-between gap-3 text-[13px]">
                            <span>Keep archive after extract</span>
                            <Switch
                              checked={selectedEntries.size > 0 ? true : keepArchive}
                              disabled={selectedEntries.size > 0}
                              onCheckedChange={setKeepArchive}
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg border-[0.5px] border-border bg-background/60 p-3 font-mono text-[12px] text-muted-foreground">
                      <div className="flex justify-between">
                        <span>Needed</span>
                        <span className="text-foreground tabular-nums">
                          {formatBytes(inspection.spacePlan.neededBytes)}
                        </span>
                      </div>
                      <div className="mt-1 flex justify-between">
                        <span>Free</span>
                        <span className="tabular-nums">
                          {formatBytes(inspection.spacePlan.freeBytes)}
                        </span>
                      </div>
                      {!inspection.spacePlan.fits && (
                        <div className="mt-1.5 border-t-[0.5px] border-border pt-1.5 text-[var(--color-danger)]">
                          Insufficient disk space for selected mode.
                        </div>
                      )}
                    </div>

                    {matchingExtractTask ? (
                      <div className="space-y-2 rounded-lg border-[0.5px] border-border bg-background/60 p-3">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-medium capitalize">
                            {matchingExtractTask.status}
                          </span>
                          <span className="font-mono tabular-nums text-muted-foreground">
                            {matchingExtractTask.progress.percent !== null
                              ? `${matchingExtractTask.progress.percent}%`
                              : '—'}
                          </span>
                        </div>
                        {matchingExtractTask.kind === 'archive-extract' &&
                          typeof matchingExtractTask.completedEntryCount === 'number' && (
                            <div className="text-[11px] text-muted-foreground">
                              Checkpoint: {matchingExtractTask.completedEntryCount} files saved
                              {matchingExtractTask.lastCompletedEntry
                                ? ` (last: ${fileNameFromPath(matchingExtractTask.lastCompletedEntry)})`
                                : ''}
                            </div>
                          )}
                        <div className="flex gap-2">
                          {(matchingExtractTask.status === 'running' ||
                            matchingExtractTask.status === 'preparing' ||
                            matchingExtractTask.status === 'queued') && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="flex-1"
                              onClick={() => void window.fasto.pauseTask(matchingExtractTask.id)}
                            >
                              <Pause className="size-3.5" />
                              Pause Extraction
                            </Button>
                          )}
                          {(matchingExtractTask.status === 'paused' ||
                            matchingExtractTask.status === 'failed') && (
                            <Button
                              size="sm"
                              className="flex-1"
                              onClick={() =>
                                void window.fasto.resumeTask(
                                  matchingExtractTask.id,
                                  password || undefined
                                )
                              }
                            >
                              <Play className="size-3.5" />
                              Resume Extraction
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void window.fasto.cancelTask(matchingExtractTask.id)}
                          >
                            <X className="size-3.5" />
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button className="w-full" onClick={() => void handleStartExtract()}>
                        {selectedEntries.size > 0
                          ? `Extract Selected (${selectedEntries.size})`
                          : inspection.state === 'resuming'
                            ? 'Resume Extraction'
                            : 'Start Extraction'}
                      </Button>
                    )}

                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        onClick={() => void handleTestIntegrity()}
                      >
                        <ShieldCheck className="size-3.5" />
                        Test integrity
                      </Button>
                      {(inspection.state === 'resuming' ||
                        matchingExtractTask?.status === 'paused') && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1"
                          onClick={() => void handleRestore()}
                        >
                          <RotateCcw className="size-3.5" />
                          Restore Extraction
                        </Button>
                      )}
                    </div>
                  </div>
                </Panel>
              </div>
            ) : (
              <Panel bodyClassName="p-0">
                <EmptyState
                  icon={<FileArchive className="size-4" />}
                  title="Drop an archive here, or open one"
                  description={
                    <>
                      ZIP, ZIP64, split ZIP (.z01), 7z, RAR, TAR, TAR.GZ, TAR.BZ2, TAR.XZ and
                      TAR.ZST are read natively. Entries stay on this machine.
                    </>
                  }
                />
              </Panel>
            )}
          </>
        ) : (
          /* Create archive. */
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Panel
              title={`Source Files & Folders (${packSources.length})`}
              icon={<FilePlus2 className="size-3.5 text-[var(--gold)]" />}
              actions={
                <div className="flex gap-1.5">
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => void handleAddPackSources('files')}
                  >
                    Add files
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => void handleAddPackSources('folder')}
                  >
                    Add folder
                  </Button>
                </div>
              }
              bodyClassName="p-0"
            >
              {packSources.length === 0 ? (
                <EmptyState
                  compact
                  icon={<PackagePlus className="size-4" />}
                  title="Nothing to pack yet"
                  description="Add files or folders to compress into a ZIP / ZIP64 archive."
                />
              ) : (
                <div className="max-h-[420px] divide-y divide-border-subtle overflow-y-auto">
                  {packSources.map((src) => (
                    <div key={src} className="flex items-center gap-3 px-4 py-2">
                      <Archive className="size-3.5 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium">
                          {fileNameFromPath(src)}
                        </div>
                        <div className="truncate font-mono text-[10.5px] text-muted-foreground">
                          {src}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${src}`}
                        onClick={() =>
                          setPackSources((prev) => prev.filter((item) => item !== src))
                        }
                        className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--color-danger-bg)] hover:text-[var(--color-danger)]"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel
              title="Compression Settings"
              icon={<PackagePlus className="size-3.5 text-[var(--gold)]" />}
            >
              <div className="flex flex-col gap-3.5">
                <div>
                  <SectionLabel className="text-[10.5px]">Output archive (.zip)</SectionLabel>
                  <div className="mt-1 flex gap-1.5">
                    <Input
                      value={packOutputPath}
                      onChange={(e) => setPackOutputPath(e.target.value)}
                      placeholder="Choose where the archive goes…"
                      className="h-8 flex-1 font-mono text-[11.5px]"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleChoosePackOutput()}
                    >
                      Save As
                    </Button>
                  </div>
                </div>

                <div>
                  <SectionLabel className="text-[10.5px]">
                    Compression level ·{' '}
                    {compressionLevel === 0 ? 'Store' : `Deflate ${compressionLevel}`}
                  </SectionLabel>
                  <select
                    value={compressionLevel}
                    onChange={(e) => setCompressionLevel(Number(e.target.value))}
                    className={`mt-1 ${selectClass}`}
                  >
                    <option value={0}>0 — Store (no compression, fastest)</option>
                    <option value={1}>1 — Fast deflate</option>
                    <option value={3}>3 — Quick deflate</option>
                    <option value={6}>6 — Balanced deflate (default)</option>
                    <option value={9}>9 — Maximum deflate</option>
                  </select>
                </div>

                <div className="flex items-center justify-between rounded-lg border-[0.5px] border-border bg-background/60 px-3 py-2 font-mono text-[11px] text-muted-foreground">
                  <span>
                    {packSources.length} source{packSources.length === 1 ? '' : 's'}
                  </span>
                  <span className="tabular-nums">reserve {formatBytes(archiveKeepFreeBytes)}</span>
                </div>

                <Button
                  disabled={packSources.length === 0 || !packOutputPath.trim() || creating}
                  onClick={() => void handleCreateArchive()}
                  className="w-full"
                >
                  <PackagePlus className="size-3.5" />
                  {creating ? 'Queuing…' : 'Create Archive'}
                </Button>
              </div>
            </Panel>
          </div>
        )}
      </div>
    </div>
  )
}
