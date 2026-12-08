import { app } from 'electron'
import { isIP } from 'node:net'
import type { NetworkInterfaceInfo } from '../shared/types'

const env: NodeJS.ProcessEnv = app.isPackaged ? {} : process.env

function positiveNumber(name: string, fallback: number): number {
  const value = Number(env[name])
  return value > 0 ? value : fallback
}

export const testKnobs = {
  userDataDir: env['FASTO_USER_DATA'],
  hideWindow: env['FASTO_E2E_HIDE_WINDOW'] === '1',
  blockBytes: positiveNumber('FASTO_E2E_BLOCK_BYTES', 8 * 1024 * 1024),
  retryBaseDelayMs: positiveNumber('FASTO_E2E_RETRY_BASE_MS', 1000),
  stallTimeoutMs: positiveNumber('FASTO_E2E_STALL_MS', 20_000),
  connectTimeoutMs: positiveNumber('FASTO_E2E_CONNECT_MS', 10_000),
  serverBusyForMs: positiveNumber('FASTO_E2E_SERVER_BUSY_MS', 5 * 60_000),
  slowWarmupMs: positiveNumber('FASTO_E2E_SLOW_WARMUP_MS', 5_000),
  slowForMs: positiveNumber('FASTO_E2E_SLOW_FOR_MS', 10_000),
  silentAfterMs: positiveNumber('FASTO_E2E_SILENT_MS', 5_000),
  hedgeAfterMs: positiveNumber('FASTO_E2E_HEDGE_MS', 2_000),
  magnetTimeoutMs: positiveNumber('FASTO_E2E_MAGNET_MS', 3 * 60_000),
  magnetGraceMs: positiveNumber('FASTO_E2E_MAGNET_GRACE_MS', 30_000),
  torrentDht: env['FASTO_E2E_DHT'] !== '0',
  torrentDhtBootstrap: env['FASTO_E2E_DHT_BOOTSTRAP']?.split(',').filter(Boolean)
}

export function testStreamsPerNetwork(): number | null {
  if (app.isPackaged) return null
  const value = Number(process.env['FASTO_E2E_STREAMS'])
  return value > 0 ? value : null
}

export function testInterfaces(): NetworkInterfaceInfo[] | null {
  if (app.isPackaged) return null
  const raw = process.env['FASTO_E2E_INTERFACES']
  if (raw === undefined) return null
  return raw
    .split(',')
    .filter(Boolean)
    .map((entry) => {
      const [id, address, subnet, kind, device] = entry.split('=')
      const inferredKind =
        kind === 'usb'
          ? ('usb' as const)
          : kind === 'wifi' ||
              id.toLowerCase().includes('wi-fi') ||
              id.toLowerCase().includes('wifi')
            ? ('wifi' as const)
            : ('ethernet' as const)
      return {
        id,
        device: device || id,
        displayName: id,
        addresses: [{ address, family: isIP(address) === 6 ? 6 : 4, subnet: subnet || undefined }],
        kind: inferredKind
      }
    })
}
