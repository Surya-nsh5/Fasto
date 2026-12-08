import type { DownloadUnitState } from '@shared/types'
import { useState } from 'react'
import type { NetworkVisual } from '../theme'
import { formatBytes, type NetworkGroup } from '../utils/format'

// The transfer map is a byte-space profile of the file: each column is a slice of consecutive
// chunks, and the bar's height is how much of that slice is in. The bar is stacked by the
// networks that delivered the bytes, so a glance shows both how far along the file is and who
// carried which stretch. Unlike the old square heatmap this scales to hundreds of thousands of
// pieces: the block list is reduced to at most BAR_COUNT columns in one pass.
const VIEW_W = 560
const VIEW_H = 84
const MAX_BARS = 180
const GRID_STEPS = [0.25, 0.5, 0.75, 1]

interface Bucket {
  start: number
  end: number
  totalBytes: number
  downloaded: number
  provisional: number
  skippedBytes: number
  missingCount: number
  skippedCount: number
  inFlightCount: number
  segments: { interfaceId: string; bytes: number }[]
}

function bucketize(
  blocks: DownloadUnitState[],
  count: number,
  orderedInterfaceIds: string[]
): Bucket[] {
  const size = blocks.length / count
  const ordered = new Set(orderedInterfaceIds)
  const buckets: Bucket[] = Array.from({ length: count }, (_, i) => ({
    start: Math.floor(i * size),
    end: Math.min(blocks.length - 1, Math.ceil((i + 1) * size) - 1),
    totalBytes: 0,
    downloaded: 0,
    provisional: 0,
    skippedBytes: 0,
    missingCount: 0,
    skippedCount: 0,
    inFlightCount: 0,
    segments: []
  }))
  const tallies = buckets.map(() => new Map<string, number>())

  blocks.forEach((block, index) => {
    const slot = Math.min(count - 1, Math.floor(index / size))
    const bucket = buckets[slot]
    const total = block.rangeEnd !== null ? block.rangeEnd - block.rangeStart + 1 : 0
    bucket.totalBytes += total
    bucket.downloaded += block.bytesDownloaded
    if (block.kind === 'torrent') bucket.provisional += block.provisionalBytes
    if (block.status === 'downloading') bucket.inFlightCount++
    else if (block.status === 'missing') {
      bucket.missingCount++
      bucket.skippedBytes += total
    } else if (block.status === 'skipped') {
      bucket.skippedCount++
      bucket.skippedBytes += total
    }

    let entries = Object.entries(block.bytesByInterface ?? {}).filter(([, bytes]) => bytes > 0)
    if (entries.length === 0 && block.interfaceId && block.bytesDownloaded > 0) {
      entries = [[block.interfaceId, block.bytesDownloaded]]
    }
    const map = tallies[slot]
    for (const [id, bytes] of entries) map.set(id, (map.get(id) ?? 0) + bytes)
  })

  buckets.forEach((bucket, slot) => {
    const map = tallies[slot]
    const known = orderedInterfaceIds
      .filter((id) => (map.get(id) ?? 0) > 0)
      .map((interfaceId) => ({ interfaceId, bytes: map.get(interfaceId)! }))
    const extras = [...map.keys()]
      .filter((id) => !ordered.has(id))
      .map((interfaceId) => ({ interfaceId, bytes: map.get(interfaceId)! }))
    bucket.segments = [...known, ...extras]
  })

  return buckets
}

interface BlockMapProps {
  blocks?: DownloadUnitState[]
  groups: NetworkGroup[]
  visuals: NetworkVisual[]
  knownSize: boolean
  remainingBytes: number
  isPaused?: boolean
  /** A torrent's map: its blocks are the torrent's pieces. */
  pieces?: boolean
  /** An NZB's map: its blocks are Usenet articles, of varying size. */
  articles?: boolean
}

/** Per-network transfer map. One column per slice of the file; stacked bar height is progress,
 * segment colour is the network that delivered those bytes. Hover reads out a column. */
export function BlockGrid({
  blocks,
  groups,
  visuals,
  knownSize,
  remainingBytes,
  isPaused = false,
  pieces = false,
  articles = false
}: BlockMapProps): React.JSX.Element {
  const unit = pieces ? 'Piece' : articles ? 'Article' : 'Chunk'
  const [hovered, setHovered] = useState<number | null>(null)

  if (blocks && blocks.length > 1) {
    const visualByInterfaceId = new Map<string, NetworkVisual>()
    groups.forEach((group, index) => {
      if (visuals[index]) visualByInterfaceId.set(group.id, visuals[index])
    })
    const orderedInterfaceIds = groups.map((group) => group.id)
    const count = Math.min(blocks.length, MAX_BARS)
    const buckets = bucketize(blocks, count, orderedInterfaceIds)

    const lastEnd = blocks.at(-1)?.rangeEnd ?? null
    const chunkBytes =
      articles && lastEnd !== null
        ? Math.round((lastEnd + 1) / blocks.length)
        : blocks[0].rangeEnd !== null
          ? blocks[0].rangeEnd - blocks[0].rangeStart + 1
          : 0

    const downloadedTotal = buckets.reduce((sum, bucket) => sum + bucket.downloaded, 0)
    const totalBytes = buckets.reduce((sum, bucket) => sum + bucket.totalBytes, 0)
    const skippedBytes = buckets.reduce((sum, bucket) => sum + bucket.skippedBytes, 0)
    const missingCount = buckets.reduce((sum, bucket) => sum + bucket.missingCount, 0)
    const inFlightCount = buckets.reduce((sum, bucket) => sum + bucket.inFlightCount, 0)
    const denominator = Math.max(1, totalBytes - skippedBytes)
    const percent = Math.min(100, Math.round((downloadedTotal / denominator) * 100))

    const barW = VIEW_W / count
    const gap = Math.min(0.8, barW * 0.22)
    const maxBarH = VIEW_H - 4

    const hoveredBucket = hovered !== null ? buckets[hovered] : undefined
    let readout = `${blocks.length} ${unit.toLowerCase()}s · ${articles ? 'about ' : ''}${formatBytes(chunkBytes)} each`
    if (hoveredBucket) {
      const range =
        hoveredBucket.start === hoveredBucket.end
          ? `#${hoveredBucket.start + 1}`
          : `#${hoveredBucket.start + 1}–#${hoveredBucket.end + 1}`
      const contributors = hoveredBucket.segments
        .map((segment) => ({
          name: visualByInterfaceId.get(segment.interfaceId)?.name,
          bytes: segment.bytes
        }))
        .filter((entry): entry is { name: string; bytes: number } => Boolean(entry.name))
        .sort((a, b) => b.bytes - a.bytes)
      const contributed = contributors.reduce((sum, entry) => sum + entry.bytes, 0)
      const parts = [
        `${unit} ${range}`,
        `${formatBytes(hoveredBucket.downloaded)} / ${formatBytes(hoveredBucket.totalBytes)}`
      ]
      if (hoveredBucket.provisional > 0) {
        parts.push(`+${formatBytes(hoveredBucket.provisional)} verifying`)
      }
      if (hoveredBucket.missingCount > 0) parts.push(`${hoveredBucket.missingCount} missing`)
      if (hoveredBucket.skippedCount > 0) parts.push(`${hoveredBucket.skippedCount} skipped`)
      if (contributed > 0) {
        parts.push(
          contributors
            .map((entry) => `${entry.name} ${Math.round((entry.bytes / contributed) * 100)}%`)
            .join(' · ')
        )
      } else {
        parts.push(hoveredBucket.inFlightCount > 0 ? 'in flight' : 'queued')
      }
      readout = parts.join(' · ')
    }

    const aria = `${unit} transfer map. ${percent}% of the download in, ${formatBytes(downloadedTotal)} of ${formatBytes(totalBytes)} verified${missingCount > 0 ? `, ${missingCount} missing` : ''}.`

    return (
      <div className="flex flex-col gap-2.5 rounded-lg border-[0.5px] border-border bg-card px-4 pt-3 pb-3.5">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
          {groups.map((group, index) => {
            const visual = visuals[index]
            if (!visual) return null
            return (
              <div
                key={group.id}
                className="flex items-center gap-1.5 font-mono text-[10.5px] leading-none font-medium text-[var(--text-secondary)]"
              >
                <span
                  className="size-[7px] shrink-0 rounded-full"
                  style={{ background: visual.solid }}
                />
                <span className="font-semibold text-foreground">{visual.name}</span>
              </div>
            )
          })}
          <div className="ml-auto min-w-0 truncate font-mono text-[10.5px] leading-none font-medium text-muted-foreground tabular-nums">
            {readout}
          </div>
        </div>

        <div
          className="relative"
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            const fraction = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
            setHovered(Math.min(count - 1, Math.floor(fraction * count)))
          }}
          onPointerLeave={() => setHovered(null)}
        >
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            preserveAspectRatio="none"
            className="block h-[84px] w-full"
            role="img"
            aria-label={aria}
          >
            {/* Read the bar against a percentage scale. */}
            {GRID_STEPS.map((step) => (
              <line
                key={step}
                x1={0}
                x2={VIEW_W}
                y1={VIEW_H - step * maxBarH}
                y2={VIEW_H - step * maxBarH}
                stroke="var(--chart-grid)"
                strokeWidth={0.5}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <line
              x1={0}
              x2={VIEW_W}
              y1={VIEW_H}
              y2={VIEW_H}
              stroke="var(--border)"
              strokeWidth={0.5}
              vectorEffect="non-scaling-stroke"
            />

            {buckets.map((bucket, index) => {
              const x = index * barW + gap / 2
              const width = Math.max(0.4, barW - gap)
              const verified = bucket.totalBytes > 0 ? bucket.downloaded / bucket.totalBytes : 0
              const provisional = bucket.totalBytes > 0 ? bucket.provisional / bucket.totalBytes : 0
              const verifiedH = Math.min(maxBarH, verified * maxBarH)
              const provisionalH = Math.min(maxBarH - verifiedH, provisional * maxBarH)
              const segTotal = bucket.segments.reduce((sum, segment) => sum + segment.bytes, 0)
              let stacked = 0
              const hoveredNow = hovered === index
              return (
                <g key={index} opacity={hovered === null || hoveredNow ? 1 : 0.72}>
                  {bucket.downloaded > 0 && (
                    <>
                      {segTotal > 0 ? (
                        bucket.segments.map((segment) => {
                          const segmentH = (segment.bytes / segTotal) * verifiedH
                          const y = VIEW_H - stacked - segmentH
                          stacked += segmentH
                          return (
                            <rect
                              key={segment.interfaceId}
                              x={x}
                              y={y}
                              width={width}
                              height={Math.max(0.2, segmentH)}
                              fill={visualByInterfaceId.get(segment.interfaceId)?.solid}
                            />
                          )
                        })
                      ) : (
                        <rect
                          x={x}
                          y={VIEW_H - verifiedH}
                          width={width}
                          height={Math.max(0.2, verifiedH)}
                          fill="var(--text-tertiary)"
                        />
                      )}
                    </>
                  )}
                  {provisionalH > 0 && (
                    <rect
                      x={x}
                      y={VIEW_H - verifiedH - provisionalH}
                      width={width}
                      height={provisionalH}
                      fill="var(--text-secondary)"
                      opacity={0.45}
                    />
                  )}
                  {bucket.missingCount > 0 && (
                    <rect
                      x={x}
                      y={Math.max(0, VIEW_H - verifiedH - 3)}
                      width={width}
                      height={2}
                      fill="var(--color-danger)"
                      opacity={0.9}
                    />
                  )}
                  {verifiedH === 0 && provisionalH === 0 && (
                    <rect
                      x={x}
                      y={VIEW_H - 1.5}
                      width={width}
                      height={1.5}
                      fill="var(--track-bg)"
                    />
                  )}
                </g>
              )
            })}

            {hovered !== null && (
              <line
                x1={(hovered + 0.5) * barW}
                x2={(hovered + 0.5) * barW}
                y1={0}
                y2={VIEW_H}
                stroke="var(--text-secondary)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {isPaused && (
            <div className="pointer-events-none absolute inset-0 bg-background/30" aria-hidden />
          )}
        </div>

        <div className="flex justify-between font-mono text-[10px] text-muted-foreground tabular-nums">
          <span>#1</span>
          <span>#{Math.ceil(blocks.length / 2)}</span>
          <span>#{blocks.length}</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t-[0.5px] border-border-subtle pt-2">
          <div className="flex h-1.5 min-w-[80px] flex-1 gap-px overflow-hidden rounded-full bg-[var(--track-bg)]">
            {knownSize ? (
              <>
                {groups.map((group, index) => (
                  <div
                    key={group.id}
                    title={visuals[index]?.name}
                    style={{
                      flex: group.bytesDownloaded || 0.0001,
                      background: visuals[index]?.solid
                    }}
                  />
                ))}
                <div style={{ flex: remainingBytes || 0.0001 }} />
              </>
            ) : (
              <div className="w-full bg-primary" />
            )}
          </div>
          <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground tabular-nums">
            {percent}% · {formatBytes(downloadedTotal)} of {formatBytes(totalBytes)}
          </span>
          {inFlightCount > 0 && (
            <span className="shrink-0 rounded-full bg-[var(--gold-bg)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--gold)] tabular-nums">
              {inFlightCount} in flight
            </span>
          )}
          {missingCount > 0 && (
            <span className="shrink-0 rounded-full bg-[var(--color-danger-bg)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--color-danger)] tabular-nums">
              {missingCount} missing
            </span>
          )}
        </div>
      </div>
    )
  }

  // Single stream / unsplittable download: a compact composition bar is the whole story.
  return (
    <div className="flex h-2 gap-px overflow-hidden rounded-[4px] bg-[var(--track-bg)]">
      {knownSize ? (
        <>
          {groups.map((group, index) => (
            <div
              key={group.id}
              style={{
                flex: group.bytesDownloaded || 0.0001,
                background: visuals[index]?.solid
              }}
            />
          ))}
          <div style={{ flex: remainingBytes || 0.0001 }} />
        </>
      ) : (
        <div className="w-full bg-primary" />
      )}
    </div>
  )
}
