import type { FastoTask } from '@shared/types'
import {
  Activity,
  Archive,
  ArrowRight,
  Download,
  FileArchive,
  FolderOpen,
  Plus,
  Search,
  Settings
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { formatBytes } from '../utils/format'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

type Result =
  | { kind: 'download'; id: string; title: string; detail: string }
  | { kind: 'archive'; id: string; title: string; detail: string; path: string }
  | { kind: 'task'; id: string; title: string; detail: string }
  | { kind: 'history'; id: string; title: string; detail: string }
  | { kind: 'action'; id: string; title: string; detail: string; run: () => void }

const GROUPS = ['Downloads', 'Archives', 'Tasks', 'History', 'Actions'] as const
type Group = (typeof GROUPS)[number]

function groupOf(result: Result): Group {
  switch (result.kind) {
    case 'download':
      return 'Downloads'
    case 'archive':
      return 'Archives'
    case 'task':
      return 'Tasks'
    case 'history':
      return 'History'
    case 'action':
      return 'Actions'
  }
}

function matches(text: string, query: string): boolean {
  return text.toLowerCase().includes(query)
}

function SearchBody({ onClose }: { onClose: () => void }): React.JSX.Element {
  const downloads = useAppStore((s) => s.downloads)
  const history = useAppStore((s) => s.history)
  const tasks = useAppStore((s) => s.tasks)
  const taskHistory = useAppStore((s) => s.taskHistory)
  const setActiveTab = useAppStore((s) => s.setActiveTab)
  const setView = useAppStore((s) => s.setView)
  const openArchiveInTab = useAppStore((s) => s.openArchiveInTab)
  const openNewDownload = useAppStore((s) => s.openNewDownload)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const q = query.trim().toLowerCase()

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const results = useMemo<Result[]>(() => {
    const all: Result[] = []
    const pushDownload = (item: {
      id: string
      fileName: string
      url: string
      destinationPath: string
      bytesDownloaded: number
      status: string
    }): void => {
      if (
        q &&
        !matches(item.fileName, q) &&
        !matches(item.url, q) &&
        !matches(item.destinationPath, q)
      )
        return
      all.push({
        kind: 'download',
        id: item.id,
        title: item.fileName,
        detail: `${item.status} · ${formatBytes(item.bytesDownloaded)} · ${item.destinationPath}`
      })
    }
    for (const item of Object.values(downloads)) pushDownload(item)
    for (const item of history) pushDownload(item)

    const taskPath = (task: FastoTask): string | undefined =>
      task.kind === 'archive-extract'
        ? task.archivePath
        : task.kind === 'archive-create'
          ? task.outputPath
          : task.kind === 'archive-test'
            ? task.archivePath
            : task.destinationPath

    const seenTasks = new Set<string>()
    for (const task of [...Object.values(tasks), ...taskHistory]) {
      if (task.kind === 'download' || seenTasks.has(task.id)) continue
      seenTasks.add(task.id)
      const path = taskPath(task)
      if (q && !matches(task.title, q) && !(path && matches(path, q))) continue
      if (path) {
        all.push({
          kind: 'archive',
          id: task.id,
          title: task.title,
          detail: `${task.kind.replace('archive-', '')} · ${task.status} · ${path}`,
          path
        })
      } else {
        all.push({
          kind: 'task',
          id: task.id,
          title: task.title,
          detail: `${task.kind.replace('archive-', '')} · ${task.status}`
        })
      }
    }

    for (const entry of taskHistory) {
      if (!q) break
      if (!matches(entry.title, q) && !(entry.destinationPath && matches(entry.destinationPath, q)))
        continue
      all.push({
        kind: 'history',
        id: `history-${entry.id}`,
        title: entry.title,
        detail: `${entry.status} · ${entry.destinationPath ?? 'no path'}`
      })
    }

    if (!q) {
      all.push({
        kind: 'action',
        id: 'new-download',
        title: 'New download',
        detail: 'Paste a link or open a .torrent / .nzb',
        run: () => openNewDownload()
      })
      all.push({
        kind: 'action',
        id: 'open-archive',
        title: 'Open archive',
        detail: 'Browse or extract a ZIP, 7z, RAR, TAR…',
        run: () => {
          setActiveTab('archives')
          void window.fasto.chooseArchiveFile().then((file) => {
            if (file) openArchiveInTab(file)
          })
        }
      })
      all.push({
        kind: 'action',
        id: 'task-manager',
        title: 'Task manager',
        detail: 'Unified queue for downloads and archive operations',
        run: () => setActiveTab('tasks')
      })
      all.push({
        kind: 'action',
        id: 'settings',
        title: 'Settings',
        detail: 'Concurrency, storage, archives and diagnostics',
        run: () => setActiveTab('settings')
      })
    }

    return all
  }, [downloads, history, tasks, taskHistory, q, openNewDownload, setActiveTab, openArchiveInTab])

  // One result per group in the flat order the list renders them.
  const grouped = useMemo(() => {
    const map = new Map<Group, Result[]>()
    for (const result of results) {
      const group = groupOf(result)
      const list = map.get(group) ?? []
      if (list.length < 6) list.push(result)
      map.set(group, list)
    }
    return GROUPS.flatMap((group) => {
      const items = map.get(group)
      return items ? [{ group, items }] : []
    })
  }, [results])
  const flat = useMemo(() => grouped.flatMap((entry) => entry.items), [grouped])
  const clamped = Math.min(selected, Math.max(0, flat.length - 1))

  const run = (result: Result): void => {
    switch (result.kind) {
      case 'download':
        setActiveTab('downloads')
        setView({ name: 'download', id: result.id })
        break
      case 'archive':
        openArchiveInTab(result.path)
        break
      case 'task':
        setActiveTab('tasks')
        break
      case 'history':
        setActiveTab('history')
        break
      case 'action':
        result.run()
        break
    }
    onClose()
  }

  return (
    <div className="flex min-h-0 flex-col">
      <DialogTitle className="sr-only">Search FASTO</DialogTitle>
      <div className="flex items-center gap-2.5 border-b-[0.5px] border-border px-4">
        <Search className="size-4 shrink-0 text-[var(--gold)]" />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setSelected(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setSelected((value) => Math.min(flat.length - 1, value + 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setSelected((value) => Math.max(0, value - 1))
            } else if (event.key === 'Enter' && flat[clamped]) {
              event.preventDefault()
              run(flat[clamped])
            }
          }}
          placeholder="Search downloads, archives, tasks…"
          aria-label="Search FASTO"
          className="h-12 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted-foreground/70"
        />
        <kbd className="shrink-0 rounded border-[0.5px] border-border bg-secondary px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
          ESC
        </kbd>
      </div>

      <div className="max-h-[420px] min-h-[120px] overflow-y-auto p-2">
        {flat.length === 0 ? (
          <div className="px-3 py-10 text-center text-[13px] text-muted-foreground">
            Nothing matches <span className="font-mono text-foreground">“{query.trim()}”</span>
          </div>
        ) : (
          grouped.map(({ group, items }) => (
            <div key={group} className="mb-1.5">
              <div className="px-2.5 py-1 font-mono text-[8.5px] font-medium tracking-[0.18em] text-[var(--text-tertiary)] uppercase">
                {group}
              </div>
              {items.map((item) => {
                const index = flat.indexOf(item)
                const active = index === clamped
                const Icon =
                  item.kind === 'download'
                    ? Download
                    : item.kind === 'archive'
                      ? FileArchive
                      : item.kind === 'history'
                        ? Archive
                        : item.kind === 'task'
                          ? Activity
                          : item.id === 'settings'
                            ? Settings
                            : item.id === 'open-archive'
                              ? FolderOpen
                              : item.id === 'new-download'
                                ? Plus
                                : ArrowRight
                return (
                  <button
                    key={`${item.kind}-${item.id}`}
                    type="button"
                    onMouseEnter={() => setSelected(index)}
                    onClick={() => run(item)}
                    className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors ${
                      active ? 'bg-[var(--gold-bg)]' : 'hover:bg-secondary'
                    }`}
                  >
                    <Icon
                      className={`size-3.5 shrink-0 ${active ? 'text-[var(--gold)]' : 'text-muted-foreground'}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{item.title}</span>
                      <span className="mt-0.5 block truncate font-mono text-[11px] text-muted-foreground">
                        {item.detail}
                      </span>
                    </span>
                    <ArrowRight
                      className={`size-3 shrink-0 ${active ? 'text-[var(--gold)]' : 'text-transparent'}`}
                    />
                  </button>
                )
              })}
            </div>
          ))
        )}
      </div>

      <div className="flex items-center gap-3 border-t-[0.5px] border-border px-4 py-2 font-mono text-[10.5px] text-muted-foreground">
        <span>↑↓ navigate</span>
        <span>↵ open</span>
        <span className="flex-1" />
        <span className="tracking-[0.14em] uppercase">FASTO Command Search</span>
      </div>
    </div>
  )
}

/** Ctrl/Cmd+K palette over everything FASTO knows: real downloads, tasks and archive paths. */
export function GlobalSearch({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[18%] max-w-[calc(100%-2rem)] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <SearchBody onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}
