import {
  ARCHIVE_TASKS_AT_ONCE,
  DOWNLOADS_AT_ONCE,
  UNIFIED_TASKS_AT_ONCE,
  type ArchiveExistingMode,
  type LogEntry
} from '@shared/types'
import {
  Archive,
  ArrowUpRight,
  Download,
  FolderOpen,
  HardDrive,
  Keyboard,
  Network,
  RefreshCw,
  ScrollText,
  Server,
  Settings2,
  SlidersHorizontal,
  TerminalSquare,
  Trash2
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { Panel, SectionLabel } from '../components/Panel'
import { ProgressBar } from '../components/ProgressBar'
import { ShortcutKeys } from '../components/ShortcutKeys'
import { StatusBadge } from '../components/StatusBadge'
import { ThemeController } from '../components/ThemeController'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Switch } from '../components/ui/switch'
import { useAppStore } from '../store/useAppStore'
import { formatBytes } from '../utils/format'

type SectionId = 'general' | 'downloads' | 'archives' | 'storage' | 'advanced'

const SECTIONS: {
  id: SectionId
  label: string
  icon: React.ComponentType<{ className?: string }>
}[] = [
  { id: 'general', label: 'General', icon: Settings2 },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'archives', label: 'Archives', icon: Archive },
  { id: 'storage', label: 'Storage', icon: HardDrive },
  { id: 'advanced', label: 'Advanced', icon: TerminalSquare }
]

const selectClass =
  'mt-1 h-8 w-full rounded-[7px] border border-input bg-background px-2.5 text-[12px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30'

/** What this window is actually running on, read from the user agent Electron reports. */
const runtimeVersions = {
  electron: /Electron\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? 'unknown',
  chromium: /Chrome\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? 'unknown'
}

function Field({
  label,
  hint,
  children
}: {
  label: string
  hint?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="min-w-0">
      <label className="text-[12px] font-medium text-[var(--text-secondary)]">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  )
}

function SettingRow({
  title,
  description,
  control
}: {
  title: string
  description?: string
  control: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-start justify-between gap-4 border-b-[0.5px] border-border-subtle py-2.5 first:pt-0 last:border-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-[13px] font-medium">{title}</div>
        {description && (
          <div className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
            {description}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center pt-0.5">{control}</div>
    </div>
  )
}

function PathField({
  label,
  value,
  onChange
}: {
  label: string
  value: string
  onChange: () => void
}): React.JSX.Element {
  return (
    <Field label={label}>
      <div className="mt-1 flex gap-1.5">
        <Input readOnly value={value} className="h-8 flex-1 font-mono text-[12px]" />
        <Button size="sm" variant="outline" onClick={onChange}>
          <FolderOpen className="size-3.5" />
          Change
        </Button>
      </div>
    </Field>
  )
}

export function SettingsScreen(): React.JSX.Element {
  const [section, setSection] = useState<SectionId>('general')

  const downloadsAtOnce = useAppStore((s) => s.downloadsAtOnce)
  const setDownloadsAtOnce = useAppStore((s) => s.setDownloadsAtOnce)
  const maxConcurrentArchiveTasks = useAppStore((s) => s.maxConcurrentArchiveTasks)
  const setMaxConcurrentArchiveTasks = useAppStore((s) => s.setMaxConcurrentArchiveTasks)
  const maxConcurrentTasks = useAppStore((s) => s.maxConcurrentTasks)
  const setMaxConcurrentTasks = useAppStore((s) => s.setMaxConcurrentTasks)

  const speedLimit = useAppStore((s) => s.speedLimit)
  const setSpeedLimit = useAppStore((s) => s.setSpeedLimit)
  const slowModeSpeed = useAppStore((s) => s.slowModeSpeed)
  const setSlowModeSpeed = useAppStore((s) => s.setSlowModeSpeed)
  const speedUnit = useAppStore((s) => s.speedUnit)
  const setSpeedUnit = useAppStore((s) => s.setSpeedUnit)

  const destinationDir = useAppStore((s) => s.destinationDir)
  const defaultDestinationDir = useAppStore((s) => s.defaultDestinationDir)
  const setDefaultDestinationDir = useAppStore((s) => s.setDefaultDestinationDir)
  const archiveOutputDir = useAppStore((s) => s.archiveOutputDir)
  const setArchiveOutputDir = useAppStore((s) => s.setArchiveOutputDir)
  const tempDir = useAppStore((s) => s.tempDir)
  const setTempDir = useAppStore((s) => s.setTempDir)

  const defaultCompressionLevel = useAppStore((s) => s.defaultCompressionLevel)
  const setDefaultCompressionLevel = useAppStore((s) => s.setDefaultCompressionLevel)
  const keepArchiveAfterExtract = useAppStore((s) => s.keepArchiveAfterExtract)
  const setKeepArchiveAfterExtract = useAppStore((s) => s.setKeepArchiveAfterExtract)
  const verifyArchiveBeforeExtract = useAppStore((s) => s.verifyArchiveBeforeExtract)
  const setVerifyArchiveBeforeExtract = useAppStore((s) => s.setVerifyArchiveBeforeExtract)
  const autoExtractDownloads = useAppStore((s) => s.autoExtractDownloads)
  const setAutoExtractDownloads = useAppStore((s) => s.setAutoExtractDownloads)
  const archiveExistingMode = useAppStore((s) => s.archiveExistingMode)
  const setArchiveExistingMode = useAppStore((s) => s.setArchiveExistingMode)
  const archiveKeepFreeBytes = useAppStore((s) => s.archiveKeepFreeBytes)
  const setArchiveKeepFreeBytes = useAppStore((s) => s.setArchiveKeepFreeBytes)
  const notificationsEnabled = useAppStore((s) => s.notificationsEnabled)
  const setNotificationsEnabled = useAppStore((s) => s.setNotificationsEnabled)

  const storageOverview = useAppStore((s) => s.storageOverview)
  const refreshStorageOverview = useAppStore((s) => s.refreshStorageOverview)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const noKeychain = useAppStore((s) => s.noKeychain)

  const [speedLimitMb, setSpeedLimitMb] = useState(
    speedLimit ? String(Math.round((speedLimit / 1024 ** 2) * 10) / 10) : ''
  )
  const [slowModeMb, setSlowModeMb] = useState(
    String(Math.round((slowModeSpeed / 1024 ** 2) * 10) / 10)
  )
  const [keepFreeMb, setKeepFreeMb] = useState(String(Math.round(archiveKeepFreeBytes / 1024 ** 2)))
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null)

  const loadLogs = (): void => {
    void window.fasto
      .recentLogs(50)
      .then(setLogs)
      .catch(() => {})
  }

  useEffect(() => {
    void refreshStorageOverview()
    loadLogs()
  }, [refreshStorageOverview])

  const pickFolder = async (current: string, apply: (path: string) => void): Promise<void> => {
    const chosen = await window.fasto.chooseDestinationFolder(current)
    if (chosen) {
      apply(chosen)
      void refreshStorageOverview()
    }
  }

  const applySpeedLimit = (): void => {
    const val = Number(speedLimitMb.trim())
    if (!speedLimitMb.trim() || !Number.isFinite(val) || val <= 0) {
      setSpeedLimit(undefined)
      setSpeedLimitMb('')
    } else {
      setSpeedLimit(Math.round(val * 1024 ** 2))
    }
  }

  const applySlowModeSpeed = (): void => {
    const val = Number(slowModeMb.trim())
    if (Number.isFinite(val) && val > 0) {
      setSlowModeSpeed(Math.round(val * 1024 ** 2))
    }
  }

  const applyKeepFree = (): void => {
    const val = Number(keepFreeMb.trim())
    if (Number.isFinite(val) && val >= 0) {
      setArchiveKeepFreeBytes(Math.round(val * 1024 ** 2))
    }
  }

  const handleCleanupTemp = async (): Promise<void> => {
    const freed = await window.fasto.cleanupTempStorage()
    setCleanupNotice(`Cleaned ${formatBytes(freed)} of unused temporary workspace files.`)
    await refreshStorageOverview()
  }

  const downloadsUsed =
    storageOverview?.downloadsTotalBytes != null && storageOverview.downloadsFreeBytes != null
      ? storageOverview.downloadsTotalBytes - storageOverview.downloadsFreeBytes
      : null
  const downloadsPercent =
    storageOverview?.downloadsTotalBytes && downloadsUsed != null
      ? (downloadsUsed / storageOverview.downloadsTotalBytes) * 100
      : 0
  const archiveUsed =
    storageOverview?.archiveTotalBytes != null && storageOverview.archiveFreeBytes != null
      ? storageOverview.archiveTotalBytes - storageOverview.archiveFreeBytes
      : null
  const archivePercent =
    storageOverview?.archiveTotalBytes && archiveUsed != null
      ? (archiveUsed / storageOverview.archiveTotalBytes) * 100
      : 0

  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-5 py-5 pb-8">
        <PageHeader
          eyebrow="System"
          title="Settings"
          description="Every change is saved immediately and applied to the running download and archive engines."
          actions={
            <StatusBadge tone="success" dot>
              {' '}
              persisted live
            </StatusBadge>
          }
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[190px_minmax(0,1fr)]">
          {/* Category rail. */}
          <nav
            aria-label="Settings sections"
            className="flex flex-row gap-1 overflow-x-auto lg:sticky lg:top-0 lg:h-fit lg:flex-col lg:overflow-visible"
          >
            {SECTIONS.map(({ id, label, icon: Icon }) => {
              const active = section === id
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setSection(id)}
                  className={`relative flex shrink-0 items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[12px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--gold-bg)] text-foreground'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  }`}
                >
                  {active && (
                    <span className="absolute top-1/2 left-0 h-3.5 w-[2px] -translate-y-1/2 rounded-full bg-[var(--gold)]" />
                  )}
                  <Icon className={`size-3.5 shrink-0 ${active ? 'text-[var(--gold)]' : ''}`} />
                  {label}
                </button>
              )
            })}
            <div className="hidden px-2.5 pt-4 font-mono text-[10.5px] leading-relaxed text-[var(--text-tertiary)] lg:block">
              FASTO {window.fasto.initialState.appVersion}
              <br />
              {window.fasto.platform}
            </div>
          </nav>

          <div className="flex min-w-0 flex-col gap-4">
            {section === 'general' && (
              <>
                <Panel
                  title="Appearance"
                  icon={<SlidersHorizontal className="size-3.5 text-[var(--gold)]" />}
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <SectionLabel>Theme</SectionLabel>
                      <div className="mt-1.5">
                        <ThemeController />
                      </div>
                    </div>
                    <Field label="Speed units">
                      <select
                        value={speedUnit}
                        onChange={(e) => setSpeedUnit(e.target.value as 'bytes' | 'bits')}
                        className={selectClass}
                      >
                        <option value="bytes">MB/s (megabytes per second)</option>
                        <option value="bits">Mbps (megabits per second)</option>
                      </select>
                    </Field>
                  </div>
                </Panel>

                <Panel
                  title="Notifications"
                  icon={<Settings2 className="size-3.5 text-[var(--gold)]" />}
                >
                  <SettingRow
                    title="Desktop notifications"
                    description="Tell me when downloads or archive operations finish or fail."
                    control={
                      <Switch
                        checked={notificationsEnabled}
                        onCheckedChange={setNotificationsEnabled}
                      />
                    }
                  />
                </Panel>

                <Panel
                  title="Keyboard shortcuts"
                  icon={<Keyboard className="size-3.5 text-[var(--gold)]" />}
                >
                  <ShortcutKeys />
                </Panel>

                <Panel
                  title="Integrations"
                  icon={<Network className="size-3.5 text-[var(--gold)]" />}
                >
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        useAppStore.setState({
                          settingsOpen: true,
                          settingsPage: null,
                          settingsShowSchedule: true
                        })
                      }
                    >
                      Download schedule
                      <ArrowUpRight className="size-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void window.fasto.openNetworkSettings()}
                    >
                      <Network className="size-3.5" />
                      OS network settings
                    </Button>
                  </div>
                </Panel>
              </>
            )}

            {section === 'downloads' && (
              <>
                <Panel
                  title="Concurrency"
                  icon={<Download className="size-3.5 text-[var(--gold)]" />}
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field
                      label={`Simultaneous downloads (${DOWNLOADS_AT_ONCE.min}–${DOWNLOADS_AT_ONCE.max})`}
                      hint="How many downloads fetch at once; the rest wait in the queue."
                    >
                      <select
                        value={downloadsAtOnce}
                        onChange={(e) => setDownloadsAtOnce(Number(e.target.value))}
                        className={selectClass}
                      >
                        {[1, 2, 3, 4].map((n) => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? 'download' : 'downloads'}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field
                      label="Total active tasks"
                      hint={`Unified across downloads and archives (${UNIFIED_TASKS_AT_ONCE.min}–${UNIFIED_TASKS_AT_ONCE.max}).`}
                    >
                      <select
                        value={maxConcurrentTasks}
                        onChange={(e) => setMaxConcurrentTasks(Number(e.target.value))}
                        className={selectClass}
                      >
                        {[1, 2, 3, 4, 6, 8].map((n) => (
                          <option key={n} value={n}>
                            {n} total tasks
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </Panel>

                <Panel
                  title="Bandwidth"
                  icon={<SlidersHorizontal className="size-3.5 text-[var(--gold)]" />}
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Global speed limit (MB/s)" hint="Blank means unlimited.">
                      <div className="mt-1 flex gap-1.5">
                        <Input
                          value={speedLimitMb}
                          onChange={(e) => setSpeedLimitMb(e.target.value)}
                          onBlur={applySpeedLimit}
                          placeholder="Unlimited"
                          className="h-8 font-mono text-[12px]"
                        />
                        <Button size="sm" variant="outline" onClick={applySpeedLimit}>
                          Apply
                        </Button>
                      </div>
                    </Field>
                    <Field
                      label="Slow mode limit (MB/s)"
                      hint="Used by the footer's slow-mode switch."
                    >
                      <div className="mt-1 flex gap-1.5">
                        <Input
                          value={slowModeMb}
                          onChange={(e) => setSlowModeMb(e.target.value)}
                          onBlur={applySlowModeSpeed}
                          className="h-8 font-mono text-[12px]"
                        />
                        <Button size="sm" variant="outline" onClick={applySlowModeSpeed}>
                          Apply
                        </Button>
                      </div>
                    </Field>
                  </div>
                </Panel>

                <Panel
                  title="Destination"
                  icon={<FolderOpen className="size-3.5 text-[var(--gold)]" />}
                >
                  <PathField
                    label="Default download location"
                    value={defaultDestinationDir || destinationDir}
                    onChange={() =>
                      void pickFolder(defaultDestinationDir || destinationDir, (dir) =>
                        setDefaultDestinationDir(dir)
                      )
                    }
                  />
                </Panel>

                <Panel
                  title="Network & Usenet"
                  icon={<Server className="size-3.5 text-[var(--gold)]" />}
                >
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        useAppStore.setState({ settingsOpen: true, settingsPage: 'usenet' })
                      }
                    >
                      <Server className="size-3.5" />
                      Usenet & network limits
                    </Button>
                  </div>
                </Panel>
              </>
            )}

            {section === 'archives' && (
              <>
                <Panel title="Defaults" icon={<Archive className="size-3.5 text-[var(--gold)]" />}>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Compression level">
                      <select
                        value={defaultCompressionLevel}
                        onChange={(e) => setDefaultCompressionLevel(Number(e.target.value))}
                        className={selectClass}
                      >
                        <option value={0}>0 — Store (fastest)</option>
                        <option value={1}>1 — Fast deflate</option>
                        <option value={3}>3 — Quick deflate</option>
                        <option value={6}>6 — Balanced (default)</option>
                        <option value={9}>9 — Maximum deflate</option>
                      </select>
                    </Field>
                    <Field label="Existing file policy">
                      <select
                        value={archiveExistingMode}
                        onChange={(e) =>
                          setArchiveExistingMode(e.target.value as ArchiveExistingMode)
                        }
                        className={selectClass}
                      >
                        <option value="fail">Stop on conflict</option>
                        <option value="rename">Keep both (rename)</option>
                        <option value="skip">Skip existing</option>
                        <option value="replace">Replace existing</option>
                      </select>
                    </Field>
                    <Field
                      label="Reserved free space (MB)"
                      hint="Extraction and packing stop before the disk gets this full."
                    >
                      <div className="mt-1 flex gap-1.5">
                        <Input
                          value={keepFreeMb}
                          onChange={(e) => setKeepFreeMb(e.target.value)}
                          onBlur={applyKeepFree}
                          className="h-8 font-mono text-[12px]"
                        />
                        <Button size="sm" variant="outline" onClick={applyKeepFree}>
                          Set
                        </Button>
                      </div>
                    </Field>
                    <Field
                      label={`Simultaneous archive tasks (${ARCHIVE_TASKS_AT_ONCE.min}–${ARCHIVE_TASKS_AT_ONCE.max})`}
                    >
                      <select
                        value={maxConcurrentArchiveTasks}
                        onChange={(e) => setMaxConcurrentArchiveTasks(Number(e.target.value))}
                        className={selectClass}
                      >
                        {[1, 2, 3, 4].map((n) => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? 'task' : 'tasks'}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </Panel>

                <Panel title="Behavior" icon={<Archive className="size-3.5 text-[var(--gold)]" />}>
                  <SettingRow
                    title="Automatically extract downloaded archives"
                    description="Detects ZIP, 7z, RAR and TAR on completion and queues extraction."
                    control={
                      <Switch
                        checked={autoExtractDownloads}
                        onCheckedChange={setAutoExtractDownloads}
                      />
                    }
                  />
                  <SettingRow
                    title="Verify integrity before extraction"
                    description="Checks CRCs and headers before writing extracted files."
                    control={
                      <Switch
                        checked={verifyArchiveBeforeExtract}
                        onCheckedChange={setVerifyArchiveBeforeExtract}
                      />
                    }
                  />
                  <SettingRow
                    title="Keep archive after extraction"
                    description="Off reclaims archive space progressively as files are written."
                    control={
                      <Switch
                        checked={keepArchiveAfterExtract}
                        onCheckedChange={setKeepArchiveAfterExtract}
                      />
                    }
                  />
                </Panel>

                <Panel
                  title="Extraction location"
                  icon={<FolderOpen className="size-3.5 text-[var(--gold)]" />}
                >
                  <PathField
                    label="Default archive output"
                    value={archiveOutputDir}
                    onChange={() => void pickFolder(archiveOutputDir, setArchiveOutputDir)}
                  />
                </Panel>
              </>
            )}

            {section === 'storage' && (
              <>
                <Panel
                  title="Locations"
                  icon={<FolderOpen className="size-3.5 text-[var(--gold)]" />}
                >
                  <div className="flex flex-col gap-3.5">
                    <PathField
                      label="Downloads"
                      value={defaultDestinationDir || destinationDir}
                      onChange={() =>
                        void pickFolder(defaultDestinationDir || destinationDir, (dir) =>
                          setDefaultDestinationDir(dir)
                        )
                      }
                    />
                    <PathField
                      label="Archive output"
                      value={archiveOutputDir}
                      onChange={() => void pickFolder(archiveOutputDir, setArchiveOutputDir)}
                    />
                    <PathField
                      label="Temporary workspace"
                      value={tempDir}
                      onChange={() => void pickFolder(tempDir, setTempDir)}
                    />
                  </div>
                </Panel>

                <Panel
                  title="Usage"
                  icon={<HardDrive className="size-3.5 text-[var(--gold)]" />}
                  actions={
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => void refreshStorageOverview()}
                    >
                      <RefreshCw className="size-3" />
                      Refresh
                    </Button>
                  }
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <div className="flex items-center justify-between">
                        <SectionLabel>Downloads drive</SectionLabel>
                        <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                          {storageOverview?.downloadsFreeBytes != null
                            ? `${formatBytes(storageOverview.downloadsFreeBytes)} free`
                            : '—'}
                        </span>
                      </div>
                      <ProgressBar value={downloadsPercent} height="h-1.5" className="mt-2" />
                      <div className="mt-1 font-mono text-[10.5px] text-[var(--text-tertiary)]">
                        {downloadsUsed != null
                          ? `${formatBytes(downloadsUsed)} of ${formatBytes(storageOverview?.downloadsTotalBytes ?? 0)} used`
                          : 'Usage unavailable'}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <SectionLabel>Archive drive</SectionLabel>
                        <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                          {storageOverview?.archiveFreeBytes != null
                            ? `${formatBytes(storageOverview.archiveFreeBytes)} free`
                            : '—'}
                        </span>
                      </div>
                      <ProgressBar value={archivePercent} height="h-1.5" className="mt-2" />
                      <div className="mt-1 font-mono text-[10.5px] text-[var(--text-tertiary)]">
                        {archiveUsed != null
                          ? `${formatBytes(archiveUsed)} of ${formatBytes(storageOverview?.archiveTotalBytes ?? 0)} used`
                          : 'Usage unavailable'}
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 border-t-[0.5px] border-border-subtle pt-3">
                    <div>
                      <SectionLabel>Temp</SectionLabel>
                      <div className="mt-1 font-mono text-[12px] tabular-nums">
                        {storageOverview ? formatBytes(storageOverview.tempSizeBytes) : '…'}
                      </div>
                    </div>
                    <div>
                      <SectionLabel>Logs</SectionLabel>
                      <div className="mt-1 font-mono text-[12px] tabular-nums">
                        {storageOverview ? formatBytes(storageOverview.logSizeBytes) : '…'}
                      </div>
                    </div>
                    <div>
                      <SectionLabel>Task DB</SectionLabel>
                      <div className="mt-1 truncate font-mono text-[10.5px] text-muted-foreground">
                        {storageOverview?.taskDbDir ?? '—'}
                      </div>
                    </div>
                  </div>
                </Panel>

                <Panel
                  title="Maintenance"
                  icon={<Trash2 className="size-3.5 text-[var(--gold)]" />}
                >
                  {cleanupNotice && (
                    <div className="mb-2 rounded-md border-[0.5px] border-[var(--color-wifi-border)] bg-[var(--color-wifi-bg)] px-3 py-1.5 text-[12px]">
                      {cleanupNotice}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => void handleCleanupTemp()}>
                      <Trash2 className="size-3.5" />
                      Clean temp (
                      {storageOverview ? formatBytes(storageOverview.tempSizeBytes) : '…'})
                    </Button>
                    {storageOverview && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void window.fasto.openPath(storageOverview.logsDir)}
                      >
                        <FolderOpen className="size-3.5" />
                        Open logs folder
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setActiveTab('storage')}>
                      <HardDrive className="size-3.5" />
                      Storage workspace
                    </Button>
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted-foreground">
                    Temp cleanup only removes workspace files no running task holds.
                  </p>
                </Panel>
              </>
            )}

            {section === 'advanced' && (
              <>
                <Panel
                  title="Diagnostics"
                  icon={<TerminalSquare className="size-3.5 text-[var(--gold)]" />}
                >
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-[11.5px] sm:grid-cols-4">
                    <div>
                      <SectionLabel>Version</SectionLabel>
                      <div className="mt-1">{window.fasto.initialState.appVersion}</div>
                    </div>
                    <div>
                      <SectionLabel>Platform</SectionLabel>
                      <div className="mt-1">{window.fasto.platform}</div>
                    </div>
                    <div>
                      <SectionLabel>Electron</SectionLabel>
                      <div className="mt-1">{runtimeVersions.electron}</div>
                    </div>
                    <div>
                      <SectionLabel>Chromium</SectionLabel>
                      <div className="mt-1">{runtimeVersions.chromium}</div>
                    </div>
                  </div>
                  {noKeychain && (
                    <div className="mt-3 rounded-md border-[0.5px] border-[var(--color-usb-border)] bg-[var(--color-usb-bg)] px-3 py-2 text-[12px] text-[var(--color-usb)]">
                      This computer has no keychain: proxy and Usenet passwords are kept only until
                      FASTO quits.
                    </div>
                  )}
                </Panel>

                <Panel
                  title="Application Logs"
                  icon={<ScrollText className="size-3.5 text-[var(--gold)]" />}
                  actions={
                    <Button size="xs" variant="outline" onClick={loadLogs}>
                      <RefreshCw className="size-3" />
                      Refresh
                    </Button>
                  }
                  bodyClassName="p-0"
                >
                  <div className="max-h-64 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed">
                    {logs.length === 0 ? (
                      <div className="text-muted-foreground">No recent log entries.</div>
                    ) : (
                      logs.map((entry, idx) => (
                        <div key={`${entry.timestamp}-${idx}`} className="py-0.5">
                          <span className="text-muted-foreground">
                            [{new Date(entry.timestamp).toLocaleTimeString()}]
                          </span>{' '}
                          <span
                            className={
                              entry.level === 'error'
                                ? 'text-[var(--color-danger)]'
                                : entry.level === 'warn'
                                  ? 'text-[var(--color-warning)]'
                                  : 'text-[var(--gold-dim)]'
                            }
                          >
                            [{entry.level.toUpperCase()}]
                          </span>{' '}
                          <span className="text-muted-foreground">[{entry.scope}]</span>{' '}
                          {entry.message}
                        </div>
                      ))
                    )}
                  </div>
                </Panel>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
