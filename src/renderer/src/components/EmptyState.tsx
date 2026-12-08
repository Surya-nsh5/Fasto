import { cn } from 'cn'

/** Quiet empty surface: an icon in a gold-ringed well, a short line, optional actions. */
export function EmptyState({
  icon,
  title,
  description,
  actions,
  className,
  compact = false
}: {
  icon?: React.ReactNode
  title: string
  description?: React.ReactNode
  actions?: React.ReactNode
  className?: string
  compact?: boolean
}): React.JSX.Element {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact ? 'gap-2 px-4 py-8' : 'gap-3 px-6 py-14',
        className
      )}
    >
      {icon && (
        <div className="mb-1 flex size-10 items-center justify-center rounded-xl border-[0.5px] border-[var(--gold-border)] bg-[var(--gold-bg)] text-[var(--gold)]">
          {icon}
        </div>
      )}
      <p className={cn('font-semibold', compact ? 'text-[13.5px]' : 'text-[16px]')}>{title}</p>
      {description && (
        <div className="max-w-[420px] text-[13px] leading-relaxed text-muted-foreground">
          {description}
        </div>
      )}
      {actions && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{actions}</div>
      )}
    </div>
  )
}
