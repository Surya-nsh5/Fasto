import { cn } from 'cn'
import { SectionLabel } from './Panel'

/** The masthead every screen opens on: section eyebrow, title, one-line purpose, actions. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  meta,
  className
}: {
  eyebrow?: string
  title: string
  description?: React.ReactNode
  actions?: React.ReactNode
  meta?: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <header className={cn('flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        {eyebrow && (
          <SectionLabel className="mb-1.5 block text-[var(--gold-dim)]">{eyebrow}</SectionLabel>
        )}
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[24px] leading-none font-bold tracking-[-0.025em]">{title}</h1>
          {meta}
        </div>
        {description && (
          <p className="mt-2 max-w-[640px] text-[13.5px] leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
