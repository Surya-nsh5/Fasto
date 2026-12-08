import type { ThemeSource } from '@shared/types'
import { Monitor, Moon, Sun } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'

const OPTIONS: {
  id: ThemeSource
  label: string
  hint: string
  icon: React.ComponentType<{ className?: string }>
}[] = [
  { id: 'light', label: 'Light', hint: 'Bright workspace', icon: Sun },
  { id: 'dark', label: 'Dark', hint: 'Low-light workspace', icon: Moon },
  { id: 'system', label: 'System', hint: 'Follows your OS', icon: Monitor }
]

/** The single theme choice, shared by Settings (and anywhere else that offers it).
 * Persisted through the store; Electron's nativeTheme applies it to the whole app. */
export function ThemeController(): React.JSX.Element {
  const themeSource = useAppStore((store) => store.themeSource)
  const setThemeSource = useAppStore((store) => store.setThemeSource)

  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1.5">
      {OPTIONS.map(({ id, label, hint, icon: Icon }) => {
        const active = themeSource === id
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setThemeSource(id)}
            className={`flex min-w-0 flex-col gap-1.5 rounded-lg border-[0.5px] px-2.5 py-2.5 text-left transition-colors ${
              active
                ? 'border-[var(--gold-border)] bg-[var(--gold-bg)]'
                : 'border-border bg-background/40 hover:border-[var(--border-strong)] hover:bg-secondary/50'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Icon
                className={`size-3.5 shrink-0 ${active ? 'text-[var(--gold)]' : 'text-muted-foreground'}`}
              />
              <span
                className={`truncate text-[13px] font-medium ${active ? 'text-foreground' : ''}`}
              >
                {label}
              </span>
              {active && (
                <span className="ml-auto size-1.5 shrink-0 rounded-full bg-[var(--gold)]" />
              )}
            </span>
            <span className="truncate text-[11.5px] text-muted-foreground">{hint}</span>
          </button>
        )
      })}
    </div>
  )
}
