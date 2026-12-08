import { SPEED_HISTORY_SECONDS } from '@shared/types'
import { useState } from 'react'
import { useFormatSpeed } from '../hooks/useFormatSpeed'

const WIDTH = 560
const HEIGHT = 104
const labelClass = 'font-mono text-[10.5px] leading-none text-muted-foreground tabular-nums'

interface ThroughputChartProps {
  order: Array<{ interfaceId: string; solid: string; name: string }>
  historyByInterface: Record<string, number[]>
  /** Where the minute ends: now, or where it paused or finished. */
  endsAt?: 'now' | 'pause' | 'end'
}

type Point = readonly [number, number]

/** Catmull-Rom through the samples, clamped so the curve never leaves the plot. `close` drops
 * the path to the ridge's baseline and back, making an area. */
function ridgePath(points: Point[], baseline: number, close: boolean): string {
  if (points.length === 0) return ''
  const at = (i: number): Point => points[Math.max(0, Math.min(points.length - 1, i))]
  const clamp = (y: number): number => Math.max(0, Math.min(baseline, y))
  let d = `M ${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = at(i - 1)
    const p1 = at(i)
    const p2 = at(i + 1)
    const p3 = at(i + 2)
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = clamp(p1[1] + (p2[1] - p0[1]) / 6)
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = clamp(p2[1] - (p3[1] - p1[1]) / 6)
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`
  }
  if (close) {
    const last = points.at(-1)!
    d += ` L ${last[0].toFixed(2)} ${baseline} L ${points[0][0].toFixed(2)} ${baseline} Z`
  }
  return d
}

/** Per-network throughput as overlapping ridges: one smooth silhouette per network instead of a
 * flat filled block, with a stippled engraving for the fill. Newest at the right edge. */
export function ThroughputChart({
  order,
  historyByInterface,
  endsAt = 'now'
}: ThroughputChartProps): React.JSX.Element {
  const formatSpeed = useFormatSpeed()
  const [hovered, setHovered] = useState<number | null>(null)

  const length = Math.max(
    0,
    ...order.map((entry) => historyByInterface[entry.interfaceId]?.length ?? 0)
  )
  const totals = Array.from({ length }, (_, i) =>
    order.reduce((sum, entry) => sum + (historyByInterface[entry.interfaceId]?.[i] ?? 0), 0)
  )
  const peakTotal = Math.max(0, ...totals)
  const latestTotal = totals[totals.length - 1] ?? 0
  const top = Math.max(1, ...totals)
  const xOf = (slot: number): number => ((slot + 0.5) / SPEED_HISTORY_SECONDS) * WIDTH

  const rows = Math.max(1, order.length)
  // Each ridge sits a little above the one in front, so their peaks overlap like a mountain
  // range. Every ridge uses the same scale (the total's peak), so heights compare across nets.
  const spacing = rows > 1 ? (HEIGHT * 0.4) / (rows - 1) : 0
  const amplitude = HEIGHT - spacing * (rows - 1)
  const baselineOf = (index: number): number => HEIGHT - (rows - 1 - index) * spacing
  const ridgeY = (value: number, baseline: number): number =>
    Math.max(0, baseline - (value / top) * amplitude)

  const secondsAgo = SPEED_HISTORY_SECONDS - 1 - (hovered ?? 0)
  const sampleAt = (id: string, slot: number): number => {
    const series = historyByInterface[id] ?? []
    const sample = slot - (SPEED_HISTORY_SECONDS - series.length)
    return sample >= 0 && sample < series.length ? series[sample] : 0
  }

  return (
    <div className="mt-2.5">
      <div
        className="relative h-[104px]"
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          const fraction = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
          setHovered(Math.round(fraction * (SPEED_HISTORY_SECONDS - 1)))
        }}
        onPointerLeave={() => setHovered(null)}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="block h-full w-full"
          role="img"
          aria-label={`Combined throughput over the last minute. Currently ${formatSpeed(latestTotal)}, fastest ${formatSpeed(peakTotal)}.`}
        >
          <defs>
            {[1, 2, 3].map((step) => (
              <pattern
                key={step}
                id={`fasto-stipple-${step}`}
                width={3.5}
                height={3.5}
                patternUnits="userSpaceOnUse"
              >
                <circle cx={1.75} cy={1.75} r={0.62} fill={`var(--chart-fill-${step})`} />
              </pattern>
            ))}
          </defs>

          {/* Quiet horizontal rules keep the plot readable without a numeric axis. */}
          {[0.25, 0.5, 0.75].map((fraction) => (
            <line
              key={fraction}
              x1={0}
              x2={WIDTH}
              y1={HEIGHT * fraction}
              y2={HEIGHT * fraction}
              stroke="var(--chart-grid)"
              strokeWidth={0.5}
              strokeDasharray="2 5"
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {order.map((entry, index) => {
            const series = historyByInterface[entry.interfaceId] ?? []
            if (series.length === 0) return null
            const baseline = baselineOf(index)
            const offset = SPEED_HISTORY_SECONDS - series.length
            const points: Point[] = series.map((value, i) => [
              xOf(offset + i),
              ridgeY(value, baseline)
            ])
            const last = points.at(-1)!
            const front = index === rows - 1
            return (
              <g key={entry.interfaceId}>
                <line
                  x1={xOf(offset)}
                  x2={xOf(SPEED_HISTORY_SECONDS - 1)}
                  y1={baseline}
                  y2={baseline}
                  stroke="var(--chart-grid)"
                  strokeWidth={0.5}
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d={ridgePath(points, baseline, true)}
                  fill={`url(#fasto-stipple-${(index % 3) + 1})`}
                  opacity={0.55 + 0.45 * ((index + 1) / rows)}
                />
                <path
                  d={ridgePath(points, baseline, false)}
                  fill="none"
                  stroke="var(--chart-line)"
                  strokeWidth={front ? 1.5 : 1}
                  strokeOpacity={0.45 + 0.55 * ((index + 1) / rows)}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
                <circle cx={last[0]} cy={last[1]} r={front ? 2.4 : 1.6} fill="var(--chart-line)" />
              </g>
            )
          })}

          {hovered !== null && (
            <line
              x1={xOf(hovered)}
              x2={xOf(hovered)}
              y1={0}
              y2={HEIGHT}
              stroke="var(--text-secondary)"
              strokeWidth={1}
              strokeDasharray="2 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11.5px] text-muted-foreground">
            No throughput recorded yet
          </div>
        )}

        {hovered !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 flex min-w-[150px] flex-col gap-1 rounded-md border-[0.5px] border-border bg-popover px-2.5 py-2 font-mono text-[12px] tabular-nums shadow-md"
            style={
              hovered > (SPEED_HISTORY_SECONDS - 1) / 2
                ? {
                    right: `calc(100% - ${((hovered + 0.5) / SPEED_HISTORY_SECONDS) * 100}% + 8px)`
                  }
                : { left: `calc(${((hovered + 0.5) / SPEED_HISTORY_SECONDS) * 100}% + 8px)` }
            }
          >
            <span className="text-[11px] text-muted-foreground">
              {secondsAgo === 0
                ? `${endsAt[0].toUpperCase()}${endsAt.slice(1)}`
                : `${secondsAgo}s ${endsAt === 'now' ? 'ago' : `before the ${endsAt}`}`}
            </span>
            {order.map((entry, index) => (
              <span key={entry.interfaceId} className="flex items-center gap-2">
                <span
                  className="size-2 rounded-full border-[0.5px] border-border"
                  style={{ background: `var(--chart-fill-${(index % 3) + 1})` }}
                />
                <span className="flex-1 truncate font-sans text-[12.5px]">{entry.name}</span>
                {formatSpeed(sampleAt(entry.interfaceId, hovered))}
              </span>
            ))}
            {order.length > 1 && (
              <span className="flex items-center gap-2 border-t-[0.5px] border-border pt-1">
                <span className="flex-1 font-sans text-[12.5px]">Total</span>
                {formatSpeed(
                  order.reduce((sum, entry) => sum + sampleAt(entry.interfaceId, hovered), 0)
                )}
              </span>
            )}
          </div>
        )}
      </div>

      <div className={`mt-1 flex justify-between ${labelClass}`}>
        <span>
          {SPEED_HISTORY_SECONDS}s {endsAt === 'now' ? 'ago' : `before the ${endsAt}`}
        </span>
        <span>{endsAt}</span>
      </div>
    </div>
  )
}
