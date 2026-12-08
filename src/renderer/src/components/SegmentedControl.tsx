import { cn } from 'cn'

export interface SegmentOption<T extends string> {
  value: T
  label: string
  icon?: React.ComponentType<{ className?: string }>
  count?: number
}

/** Compact view switcher: a raised charcoal well with one gold-lit option. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  className
}: {
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  size?: 'xs' | 'sm'
  className?: string
}): React.JSX.Element {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-lg border-[0.5px] border-border bg-background/60 p-0.5',
        className
      )}
    >
      {options.map((option) => {
        const active = option.value === value
        const Icon = option.icon
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[6px] font-medium whitespace-nowrap transition-colors',
              size === 'xs' ? 'h-[24px] px-2 text-[12px]' : 'h-[28px] px-2.5 text-[13px]',
              active
                ? 'bg-[var(--bg-tertiary)] text-foreground shadow-[0_0_0_0.5px_var(--border),inset_0_1px_0_rgba(255,255,255,0.04)]'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {Icon && <Icon className={cn('shrink-0', size === 'xs' ? 'size-3' : 'size-3.5')} />}
            {option.label}
            {option.count !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1 font-mono text-[10px] tabular-nums',
                  active ? 'bg-[var(--gold-bg)] text-[var(--gold)]' : 'bg-secondary'
                )}
              >
                {option.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
