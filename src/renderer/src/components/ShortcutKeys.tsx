const isMac = window.fasto.platform === 'darwin'
const mod = isMac ? '⌘' : 'Ctrl'

/** Every shortcut the window really listens for, and what it does. Read-only reference. */
const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: `${mod} K`, label: 'Global search' },
  { keys: `${mod} N`, label: 'New download' },
  { keys: `${mod} ,`, label: 'Speed & data limits' },
  { keys: `${mod} F`, label: 'Search the download list' },
  { keys: `${mod} A`, label: 'Select all downloads' },
  { keys: 'Delete', label: 'Remove selected downloads' },
  { keys: 'Esc', label: 'Clear selection / close' },
  { keys: `${mod} V`, label: 'Paste a link anywhere' },
  { keys: '↑ ↓', label: 'Move through search results' },
  { keys: 'Enter', label: 'Open the selected result' }
]

export function ShortcutKeys(): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
      {SHORTCUTS.map((shortcut) => (
        <div
          key={`${shortcut.keys}-${shortcut.label}`}
          className="flex items-center justify-between gap-3 border-b-[0.5px] border-border-subtle py-2 last:border-0"
        >
          <span className="text-[12.5px] text-[var(--text-secondary)]">{shortcut.label}</span>
          <kbd className="shrink-0 rounded border-[0.5px] border-border bg-secondary px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
            {shortcut.keys}
          </kbd>
        </div>
      ))}
    </div>
  )
}
