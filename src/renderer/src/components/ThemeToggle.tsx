import type { ThemeSource } from '@shared/types'
import { useAppStore } from '../store/useAppStore'
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip'

const OPTIONS: {
  id: ThemeSource
  label: string
  next: ThemeSource
  icon: React.JSX.Element
}[] = [
  {
    id: 'light',
    label: 'Light',
    next: 'dark',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.3" />
        <path
          d="M8 1.5v1.6M8 12.9v1.6M14.5 8h-1.6M3.1 8H1.5M12.4 3.6l-1.13 1.13M4.73 11.27L3.6 12.4M12.4 12.4l-1.13-1.13M4.73 4.73L3.6 3.6"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
    )
  },
  {
    id: 'dark',
    label: 'Dark',
    next: 'system',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
        <path
          d="M13.5 9.85A5.6 5.6 0 0 1 6.15 2.5a5.6 5.6 0 1 0 7.35 7.35Z"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>
    )
  },
  {
    id: 'system',
    label: 'System',
    next: 'light',
    icon: (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
        <rect
          x="1.8"
          y="2.8"
          width="12.4"
          height="8.4"
          rx="1.2"
          stroke="currentColor"
          strokeWidth="1.3"
        />
        <path
          d="M5.5 14h5M8 11.2V14"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
    )
  }
]

/** One-click theme cycle: Light → Dark → System. The full choice lives in Settings. */
export function ThemeToggle(): React.JSX.Element {
  const themeSource = useAppStore((store) => store.themeSource)
  const setThemeSource = useAppStore((store) => store.setThemeSource)

  const current = OPTIONS.find((option) => option.id === themeSource) ?? OPTIONS[1]
  const next = OPTIONS.find((option) => option.id === current.next)!
  const label = `Theme: ${current.label}. Switch to ${next.label}.`

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            onClick={() => setThemeSource(current.next)}
            className="flex size-[24px] shrink-0 cursor-default items-center justify-center rounded-[5px] border-[0.5px] border-border bg-secondary text-[var(--text-secondary)] transition-colors hover:text-foreground [-webkit-app-region:no-drag]"
          >
            {current.icon}
          </button>
        }
      />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
