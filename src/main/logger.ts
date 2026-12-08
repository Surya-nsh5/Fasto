import { appendFile, chmod, mkdir, rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { LogEntry } from '../shared/types'
import { redactSecrets } from '../shared/security'

const MAX_LOG_BYTES = 5 * 1024 * 1024
const RING_CAP = 300

const ring: LogEntry[] = []
let writeChain: Promise<void> = Promise.resolve()
let permissionsChecked = false

export function logsDirPath(): string {
  return join(app.getPath('userData'), 'logs')
}

export function logFilePath(): string {
  return join(logsDirPath(), 'fasto.log')
}

async function appendLine(line: string): Promise<void> {
  const dir = logsDirPath()
  const file = logFilePath()
  await mkdir(dir, { recursive: true })
  if (!permissionsChecked) {
    permissionsChecked = true
    // Logs are private diagnostics; tighten a file left by an older build (no-op on Windows).
    await chmod(file, 0o600).catch(() => {})
  }
  try {
    const st = await stat(file)
    if (st.size >= MAX_LOG_BYTES) {
      await rename(file, join(dir, 'fasto.log.1')).catch(() => {})
    }
  } catch {
    // Log file does not exist yet.
  }
  await appendFile(file, line, { encoding: 'utf8', mode: 0o600 })
}

export function log(
  level: LogEntry['level'],
  scope: string,
  message: string,
  detail?: unknown
): void {
  const fullMessage = redactSecrets(
    detail === undefined
      ? message
      : `${message}: ${detail instanceof Error ? detail.stack || detail.message : String(detail)}`
  )
  const entry: LogEntry = {
    timestamp: Date.now(),
    level,
    scope,
    message: fullMessage
  }
  ring.push(entry)
  if (ring.length > RING_CAP) ring.shift()

  const iso = new Date(entry.timestamp).toISOString()
  const line = `[${iso}] [${level.toUpperCase()}] [${scope}] ${fullMessage}\n`
  if (level === 'error') {
    console.error(`[fasto:${scope}]`, fullMessage)
  } else if (level === 'warn') {
    console.warn(`[fasto:${scope}]`, fullMessage)
  } else if (level === 'debug' && process.env['FASTO_DEBUG'] === '1') {
    console.debug(`[fasto:${scope}]`, fullMessage)
  }

  writeChain = writeChain.then(() => appendLine(line)).catch(() => {})
}

export const logger = {
  info: (scope: string, msg: string, detail?: unknown): void => log('info', scope, msg, detail),
  warn: (scope: string, msg: string, detail?: unknown): void => log('warn', scope, msg, detail),
  error: (scope: string, msg: string, detail?: unknown): void => log('error', scope, msg, detail),
  debug: (scope: string, msg: string, detail?: unknown): void => log('debug', scope, msg, detail)
}

export function getRecentLogs(limit = 100): LogEntry[] {
  return ring.slice(-Math.max(1, Math.min(limit, RING_CAP))).reverse()
}

export async function flushLogs(): Promise<void> {
  await writeChain
}
