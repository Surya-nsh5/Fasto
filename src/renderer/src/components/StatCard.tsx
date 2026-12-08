import { cn } from 'cn'
import { SectionLabel } from './Panel'

/** One operational figure. Values are always real application state, set in the technical face. */
export function StatCard({
  label,
  value,
  unit,
  note,
  icon,
  accent = false,
  onClick,
  className
}: {
  label: string
  value: React.ReactNode
  unit?: string
  note?: React.ReactNode
  icon?: React.ReactNode
  /** Gold emphasis for the card that matters most right now. */
  accent?: boolean
  /** Makes the whole card a target (e.g. opening the storage screen). */
  onClick?: () => void
  className?: string
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'relative min-w-0 overflow-hidden rounded-lg border-[0.5px] bg-card px-4 py-3.5 transition-colors',
        accent
          ? 'border-[var(--gold-border)]'
          : 'border-border hover:border-[var(--border-strong)]',
        className
      )}
    >
      {onClick && (
        <button
          type="button"
          aria-label={`Open ${label}`}
          onClick={onClick}
          className="absolute inset-0 z-10 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <SectionLabel>{label}</SectionLabel>
        {icon && (
          <span className={cn('shrink-0', accent ? 'text-[var(--gold)]' : 'text-muted-foreground')}>
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span
          className={cn(
            'truncate font-mono text-[26px] leading-none font-semibold tracking-[-0.03em] tabular-nums',
            accent && 'text-[var(--gold-bright)]'
          )}
        >
          {value}
        </span>
        {unit && (
          <span className="shrink-0 font-mono text-[11.5px] font-medium text-muted-foreground">
            {unit}
          </span>
        )}
      </div>
      {note !== undefined && (
        <div className="mt-2 truncate font-mono text-[12px] leading-none text-muted-foreground">
          {note}
        </div>
      )}
    </div>
  )
}
