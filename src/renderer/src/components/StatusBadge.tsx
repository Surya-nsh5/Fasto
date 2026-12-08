import { cn } from 'cn'

export type BadgeTone = 'gold' | 'success' | 'warning' | 'danger' | 'neutral' | 'steel'

const TONE: Record<BadgeTone, string> = {
  gold: 'border-[var(--gold-border)] bg-[var(--gold-bg)] text-[var(--gold)]',
  success: 'border-[var(--color-wifi-border)] bg-[var(--color-wifi-bg)] text-[var(--color-wifi)]',
  warning: 'border-[var(--color-usb-border)] bg-[var(--color-usb-bg)] text-[var(--color-usb)]',
  danger:
    'border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] text-[var(--color-danger)]',
  neutral: 'border-border bg-secondary text-muted-foreground',
  steel:
    'border-[var(--color-ethernet-border)] bg-[var(--color-ethernet-bg)] text-[var(--color-ethernet)]'
}

/** Compact monospace status chip: QUEUED, RUNNING, ZIP, HIGH… */
export function StatusBadge({
  tone = 'neutral',
  dot = false,
  pulse = false,
  className,
  children
}: {
  tone?: BadgeTone
  dot?: boolean
  /** A slow glow for live states; still under reduced motion. */
  pulse?: boolean
  className?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-[5px] border-[0.5px] px-2 py-[3px] font-mono text-[11px] leading-none font-medium tracking-[0.06em] uppercase whitespace-nowrap',
        TONE[tone],
        className
      )}
    >
      {dot && (
        <span
          className="size-1.5 shrink-0 rounded-full bg-current"
          style={pulse ? { animation: 'fasto-glow 2.4s ease-in-out infinite' } : undefined}
        />
      )}
      {children}
    </span>
  )
}
