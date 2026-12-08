import { cn } from 'cn'

export interface ProgressSegment {
  id: string
  /** 0–1 share of the whole. */
  share: number
  color: string
}

/** A thin progress rail. Either one gold fill, or per-network segments. */
export function ProgressBar({
  value,
  segments,
  height = 'h-1.5',
  tone = 'gold',
  className,
  dimmed = false
}: {
  /** 0–100, ignored when segments are given. */
  value?: number
  segments?: ProgressSegment[]
  height?: string
  tone?: 'gold' | 'success' | 'danger' | 'muted'
  className?: string
  /** Keeps the colors but reads as not moving (paused/queued). */
  dimmed?: boolean
}): React.JSX.Element {
  const fill =
    tone === 'success'
      ? 'var(--color-success)'
      : tone === 'danger'
        ? 'var(--color-danger)'
        : tone === 'muted'
          ? 'var(--text-tertiary)'
          : 'var(--gold)'

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === undefined ? undefined : Math.round(value)}
      className={cn(
        'flex w-full overflow-hidden rounded-full bg-[var(--track-bg)]',
        height,
        dimmed && 'opacity-40',
        className
      )}
    >
      {segments ? (
        segments.map((segment) => (
          <div
            key={segment.id}
            className="h-full transition-[width] duration-500 ease-out"
            style={{
              width: `${Math.min(100, Math.max(0, segment.share * 100))}%`,
              background: segment.color
            }}
          />
        ))
      ) : (
        <div
          className="h-full overflow-hidden rounded-full transition-[width] duration-500 ease-out"
          style={{
            width: `${Math.min(100, Math.max(value && value > 0 ? 1.5 : 0, value ?? 0))}%`,
            background: fill
          }}
        />
      )}
    </div>
  )
}
