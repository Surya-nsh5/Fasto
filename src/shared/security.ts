// Small, dependency-free safety helpers shared by the main process and the tests.
// They are deliberately pure so the boundary rules can be unit-tested without Electron.

/** Longer than any real extension. Past this, what follows the last dot is part of a title
 * ("St. Louis Cardinals vs Chicago Cubs full game replay…"), shortened along with the rest. */
export const MAX_EXTENSION_BYTES = 32

/** A server-provided name as one safe path component: never a path, an NTFS data stream or a
 * control sequence, and never a Windows device name. */
export function sanitizeFileName(fileName: string): string {
  let safe = fileName.replace(/[\\/]/g, '_').replace(/\p{Cc}/gu, '_')
  if (process.platform === 'win32') {
    safe = safe.replace(/[<>:"|?*]/g, '_').replace(/[ .]+$/, '')
    if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(safe)) safe = `_${safe}`
  }
  return !safe || /^\.+$/.test(safe) ? 'download' : safe
}

/** An http(s) URL, or null. Every redirect hop must pass through this: `new URL` alone happily
 * yields `file:`, `javascript:` or a nonsense scheme, and the transfer code would then hand it
 * to the plain HTTP client. */
export function safeHttpUrl(value: string | URL, base?: string | URL): URL | null {
  let url: URL
  try {
    url = value instanceof URL ? new URL(value.href) : new URL(value, base)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (!url.hostname) return null
  return url
}

const SECRET_QUERY =
  /([?&](?:token|access[_-]?token|refresh[_-]?token|id[_-]?token|auth|authorization|api[_-]?key|apikey|key|password|passwd|pwd|secret|sig|signature|session|sessionid|sid|credential|policy)=)[^&#\s"']+/gi
const SECRET_HEADER = /((?:proxy-)?authorization|cookie|set-cookie)(\s*[:=]\s*)[^\r\n]+/gi
const BEARER = /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi
const URL_USERINFO = /\b(https?:\/\/)[^/\s@]+@/gi

/** Log text with credentials taken out: secret-looking query values, auth/cookie headers,
 * bearer/basic tokens and URL userinfo. Download links routinely carry single-use tokens, and
 * a log file is copied into bug reports. */
export function redactSecrets(text: string): string {
  return text
    .replace(URL_USERINFO, '$1[redacted]@')
    .replace(SECRET_QUERY, '$1[redacted]')
    .replace(SECRET_HEADER, '$1$2[redacted]')
    .replace(BEARER, '$1 [redacted]')
}
