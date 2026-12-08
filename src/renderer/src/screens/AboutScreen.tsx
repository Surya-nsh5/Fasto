import {
  Archive,
  Command,
  Cpu,
  Download,
  FolderArchive,
  Keyboard,
  Network,
  PackagePlus,
  ShieldCheck,
  Sparkles
} from 'lucide-react'
import { FastoLogo } from '../components/FastoLogo'
import { PageHeader } from '../components/PageHeader'
import { Panel, SectionLabel } from '../components/Panel'
import { StatusBadge } from '../components/StatusBadge'

const runtime = {
  electron: /Electron\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? 'unknown',
  chromium: /Chrome\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? 'unknown'
}

const isMac = window.fasto.platform === 'darwin'
const mod = isMac ? '⌘' : 'Ctrl'

const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: `${mod} K`, label: 'Command search' },
  { keys: `${mod} N`, label: 'New download' },
  { keys: `${mod} ,`, label: 'Speed & data limits' },
  { keys: `${mod} F`, label: 'Search the download list' },
  { keys: `${mod} A`, label: 'Select all downloads' },
  { keys: 'Delete', label: 'Remove selected downloads' },
  { keys: 'Esc', label: 'Clear selection / close' },
  { keys: `${mod} V`, label: 'Paste a link anywhere' }
]

export function AboutScreen(): React.JSX.Element {
  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-5 py-5 pb-8">
        <PageHeader eyebrow="System" title="About FASTO" />

        {/* Identity band. */}
        <div className="relative overflow-hidden rounded-xl border-[0.5px] border-[var(--gold-border)] bg-[image:var(--hero-bg)] px-6 py-7">
          <div
            aria-hidden
            className="technical-grid pointer-events-none absolute inset-0 opacity-40"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-[radial-gradient(circle,var(--gold-bg),transparent_65%)]"
          />
          <div className="relative flex flex-wrap items-center gap-5">
            <div className="flex size-16 items-center justify-center rounded-2xl border-[0.5px] border-[var(--gold-border)] bg-[var(--bg-secondary)] shadow-[0_0_40px_-12px_var(--gold)]">
              <FastoLogo className="size-10" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-mono text-[26px] leading-none font-bold tracking-[0.16em]">
                  FASTO
                </h2>
                <StatusBadge tone="gold">v{window.fasto.initialState.appVersion}</StatusBadge>
              </div>
              <p className="mt-2 text-[13px] text-[var(--text-secondary)]">
                Unified Download Manager & Archive Manager
              </p>
              <p className="mt-1 max-w-[600px] text-[12px] leading-relaxed text-muted-foreground">
                One desktop application, one task queue and one storage layer for every transfer and
                archive operation.
              </p>
            </div>
            <div className="ml-auto hidden shrink-0 text-right sm:block">
              <SectionLabel>Runtime</SectionLabel>
              <div className="mt-1 font-mono text-[11.5px]">Electron {runtime.electron}</div>
              <div className="font-mono text-[11px] text-muted-foreground">
                Chromium {runtime.chromium}
              </div>
              <div className="mt-1 font-mono text-[11px] text-muted-foreground capitalize">
                {window.fasto.platform}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel
            title="Download Engine"
            icon={<Download className="size-3.5 text-[var(--gold)]" />}
          >
            <ul className="flex flex-col gap-2.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
              <li className="flex gap-2.5">
                <Network className="mt-0.5 size-3.5 shrink-0 text-[var(--color-success)]" />
                <span>
                  <span className="font-medium text-foreground">HTTP / HTTPS</span> with ranged,
                  multi-connection transfers, pause/resume and block-level progress.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Network className="mt-0.5 size-3.5 shrink-0 text-[var(--color-success)]" />
                <span>
                  <span className="font-medium text-foreground">BitTorrent</span> through the
                  bundled WebTorrent engine, with per-file selection and peer visibility.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Network className="mt-0.5 size-3.5 shrink-0 text-[var(--color-success)]" />
                <span>
                  <span className="font-medium text-foreground">Usenet / NZB</span> with optional
                  backup server, par2 repair and post-processing.
                </span>
              </li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-1.5 border-t-[0.5px] border-border-subtle pt-3">
              {['multi-network', 'scheduler', 'speed limits', 'data limits', 'browser bridge'].map(
                (tag) => (
                  <StatusBadge key={tag} tone="neutral">
                    {tag}
                  </StatusBadge>
                )
              )}
            </div>
          </Panel>

          <Panel title="Archive Engine" icon={<Archive className="size-3.5 text-[var(--gold)]" />}>
            <ul className="flex flex-col gap-2.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
              <li className="flex gap-2.5">
                <FolderArchive className="mt-0.5 size-3.5 shrink-0 text-[var(--gold)]" />
                <span>
                  <span className="font-medium text-foreground">Read</span> ZIP, ZIP64, split ZIP
                  (.z01), 7z, RAR, TAR, TAR.GZ, TAR.BZ2, TAR.XZ and TAR.ZST.
                </span>
              </li>
              <li className="flex gap-2.5">
                <PackagePlus className="mt-0.5 size-3.5 shrink-0 text-[var(--gold)]" />
                <span>
                  <span className="font-medium text-foreground">Create</span> ZIP / ZIP64 archives
                  with Store or Deflate levels 1–9.
                </span>
              </li>
              <li className="flex gap-2.5">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[var(--gold)]" />
                <span>
                  <span className="font-medium text-foreground">Verify</span> integrity, extract
                  selectively, and restore interrupted extractions.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Sparkles className="mt-0.5 size-3.5 shrink-0 text-[var(--gold)]" />
                <span>
                  Password-protected archives, conflict policy, reserved free space and automatic
                  extraction of finished downloads.
                </span>
              </li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-1.5 border-t-[0.5px] border-border-subtle pt-3">
              {['selective extract', 'in-place reclaim', 'auto-extract', 'unified tasks'].map(
                (tag) => (
                  <StatusBadge key={tag} tone="gold">
                    {tag}
                  </StatusBadge>
                )
              )}
            </div>
          </Panel>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel title="Keyboard" icon={<Keyboard className="size-3.5 text-[var(--gold)]" />}>
            <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
              {SHORTCUTS.map((shortcut) => (
                <div
                  key={shortcut.keys}
                  className="flex items-center justify-between gap-3 border-b-[0.5px] border-border-subtle py-1.5 last:border-0"
                >
                  <span className="text-[12px] text-[var(--text-secondary)]">{shortcut.label}</span>
                  <kbd className="shrink-0 rounded border-[0.5px] border-border bg-secondary px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                    {shortcut.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Build" icon={<Cpu className="size-3.5 text-[var(--gold)]" />}>
            <div className="flex flex-col gap-2 font-mono text-[11px]">
              <div className="flex justify-between gap-3 border-b-[0.5px] border-border-subtle pb-1.5">
                <span className="text-muted-foreground">Application</span>
                <span>FASTO {window.fasto.initialState.appVersion}</span>
              </div>
              <div className="flex justify-between gap-3 border-b-[0.5px] border-border-subtle pb-1.5">
                <span className="text-muted-foreground">Platform</span>
                <span className="capitalize">{window.fasto.platform}</span>
              </div>
              <div className="flex justify-between gap-3 border-b-[0.5px] border-border-subtle pb-1.5">
                <span className="text-muted-foreground">Shell</span>
                <span>Electron {runtime.electron}</span>
              </div>
              <div className="flex justify-between gap-3 border-b-[0.5px] border-border-subtle pb-1.5">
                <span className="text-muted-foreground">Renderer</span>
                <span>React · Chromium {runtime.chromium}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">License</span>
                <span>MIT AND Apache-2.0</span>
              </div>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Third-party components are listed in THIRD_PARTY_NOTICES with their own licenses.
            </p>
          </Panel>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border-[0.5px] border-border bg-card px-4 py-3 font-mono text-[10.5px] text-muted-foreground">
          <Command className="size-3 text-[var(--gold)]" />
          <span className="tracking-[0.14em] uppercase">FASTO Control Deck</span>
          <span className="gold-rule h-px flex-1" />
          <span>Downloads · Archives · One queue</span>
        </div>
      </div>
    </div>
  )
}
