import type { SpeedUnit } from '@shared/types'
import { useDownloadSchedule } from '../hooks/useDownloadSchedule'
import { useFormatSpeed, useFormatSpeedLimit } from '../hooks/useFormatSpeed'
import { useFreeSpace } from '../hooks/useFreeSpace'
import { useAppStore } from '../store/useAppStore'
import { formatBytes } from '../utils/format'
import { ScreenFooter } from './ScreenFooter'
import { ThemeToggle } from './ThemeToggle'
import { Switch } from './ui/switch'
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip'

function SpeedUnitToggle(): React.JSX.Element {
  const speedUnit = useAppStore((store) => store.speedUnit)
  const setSpeedUnit = useAppStore((store) => store.setSpeedUnit)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ToggleGroup
            aria-label="Speed units"
            value={[speedUnit]}
            onValueChange={(values) => {
              if (values[0] !== undefined) setSpeedUnit(values[0] as SpeedUnit)
            }}
            size="xs"
            spacing={0.5}
            className="h-[24px] rounded-[5px] border-[0.5px] border-border p-0.5 [-webkit-app-region:no-drag]"
          >
            {(['bytes', 'bits'] as const).map((unit) => (
              <ToggleGroupItem
                key={unit}
                value={unit}
                className="h-full rounded-[3px] px-1.5 font-mono text-[11px] font-medium text-muted-foreground aria-pressed:bg-[var(--gold-bg)] aria-pressed:text-[var(--gold)]"
              >
                {unit === 'bytes' ? 'MB/s' : 'Mbps'}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        }
      />
      <TooltipContent>Speed units</TooltipContent>
    </Tooltip>
  )
}

export function StatusBar(): React.JSX.Element {
  const formatSpeed = useFormatSpeed()
  const formatSpeedLimit = useFormatSpeedLimit()
  const { message } = useDownloadSchedule()
  const waiting = useAppStore(
    (store) => Object.values(store.tasks).filter((task) => task.status === 'queued').length
  )
  const totalSpeed = useAppStore((store) =>
    Object.values(store.downloads)
      .filter((d) => d.status === 'downloading')
      .reduce((sum, d) => sum + d.speedBytesPerSec, 0)
  )
  const slowMode = useAppStore((store) => store.slowMode)
  const slowModeSpeed = useAppStore((store) => store.slowModeSpeed)
  const setSlowMode = useAppStore((store) => store.setSlowMode)
  const destinationDir = useAppStore((store) => store.destinationDir)
  const free = useFreeSpace(destinationDir)

  const status = [
    free !== null && `${formatBytes(free)} free`,
    totalSpeed > 0 && `${formatSpeed(totalSpeed)}`,
    waiting > 0 && `${waiting} queued`
  ].filter(Boolean)

  return (
    <ScreenFooter className="h-[32px] gap-4 border-t-[0.5px] border-t-[var(--footer-border)] bg-[var(--sidebar-bg)] px-4 py-0 font-mono text-[11px] text-muted-foreground">
      <span className="flex min-w-0 flex-1 items-center gap-2 truncate tabular-nums">
        <span
          className={`size-1.5 shrink-0 rounded-full ${
            totalSpeed > 0 ? 'bg-[var(--color-success)]' : 'bg-[var(--border-strong)]'
          }`}
          style={totalSpeed > 0 ? { animation: 'fasto-glow 2.4s ease-in-out infinite' } : undefined}
        />
        {status.length > 0 ? status.join('  ·  ') : 'Idle'}
      </span>
      {message && (
        <span className="hidden truncate text-[var(--gold-dim)] sm:inline">{message}</span>
      )}
      <div className="flex shrink-0 items-center gap-2.5">
        <Tooltip>
          <TooltipTrigger
            render={
              <label className="flex items-center gap-1.5">
                <span className="text-[11px]">Slow mode</span>
                <Switch checked={slowMode} onCheckedChange={setSlowMode} />
              </label>
            }
          />
          <TooltipContent>Limit downloads to {formatSpeedLimit(slowModeSpeed)}</TooltipContent>
        </Tooltip>
        <SpeedUnitToggle />
        <ThemeToggle />
      </div>
    </ScreenFooter>
  )
}
