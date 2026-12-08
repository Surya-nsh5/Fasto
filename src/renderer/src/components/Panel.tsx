import { cn } from 'cn'

/** A surface block of the command deck: hairline border, charcoal fill, quiet header. */
export function Panel({
  title,
  icon,
  actions,
  className,
  bodyClassName,
  children
}: {
  title?: React.ReactNode
  icon?: React.ReactNode
  actions?: React.ReactNode
  className?: string
  bodyClassName?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col rounded-lg border-[0.5px] border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
        className
      )}
    >
      {title !== undefined && (
        <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b-[0.5px] border-border px-4 py-2.5">
          {icon}
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          <div className="flex-1" />
          {actions}
        </div>
      )}
      <div className={cn('min-w-0 flex-1 p-4', bodyClassName)}>{children}</div>
    </section>
  )
}

/** Small all-caps label used above figures and field groups. */
export function SectionLabel({
  children,
  className
}: {
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <span
      className={cn(
        'font-mono text-[11px] leading-none font-medium tracking-[0.14em] text-muted-foreground uppercase',
        className
      )}
    >
      {children}
    </span>
  )
}
