const IPC_INVOKE_PREFIX = /^Error invoking remote method '[^']*':\s*/
const NESTED_ERROR_PREFIX = /^Error:\s*/

const LINK_REFUSED = /status (401|403|404|410|416) for range request/

export function linkRefused(error: string | undefined | null): boolean {
  return !!error && LINK_REFUSED.test(error)
}

const ERROR_HINTS: Array<{ pattern: RegExp; message: string }> = [
  {
    pattern: /ENOSPC|EDQUOT|not enough free space|disk is full|storage full/i,
    message: 'There isn’t enough disk space. Free up space or choose another folder.'
  },
  {
    pattern: /EACCES|EPERM/,
    message:
      'FASTO doesn’t have permission to access this file or folder. Check its permissions or choose another folder.'
  },
  {
    pattern: /ENOENT/,
    message: 'The file or folder is missing. Check the location and try again.'
  },
  { pattern: /EROFS/, message: 'This drive is read-only. Choose another folder.' },
  {
    pattern: /EIO/,
    message: 'FASTO couldn’t read or write to disk. Check the drive and try again.'
  },
  {
    pattern: /incorrect password|wrong password/i,
    message: 'The archive password is incorrect. Please check and try again.'
  },
  {
    pattern: /password protected|password needed/i,
    message: 'This archive is password protected. Enter the password to continue.'
  },
  {
    pattern: /damaged|corrupt|bad data|crc/i,
    message: 'The archive appears damaged or corrupted.'
  },
  {
    pattern: /does not include RAR support|unsupported|cannot decode/i,
    message: 'This archive format or compression method is not supported.'
  },
  {
    pattern:
      /Invalid torrent metadata|Invalid torrent|Invalid info hash|Invalid infoHash|Invalid magnet/i,
    message: 'FASTO couldn’t read this torrent. Try another magnet link or .torrent file.'
  },
  {
    pattern: LINK_REFUSED,
    message: 'This link no longer works. Paste a new link to continue.'
  },
  {
    pattern: /Download is incomplete/,
    message: 'FASTO couldn’t download every part of the file. Try downloading again.'
  },
  {
    pattern: /Download file size does not match/,
    message:
      'The downloaded file has an unexpected size. FASTO couldn’t save the completed file. Try downloading again.'
  },
  {
    pattern: /Proxy authentication required|HTTP 407/i,
    message: 'Proxy authentication failed — check your proxy username and password.'
  },
  {
    pattern: /SOCKS5 authentication failed/i,
    message: 'SOCKS5 proxy authentication failed — check your username and password.'
  },
  {
    pattern: /Connecting to proxy .* timed out/i,
    message: 'Connecting to proxy timed out — check the proxy host, port, and your network.'
  },
  {
    pattern: /Proxy CONNECT failed/i,
    message: 'The HTTP proxy rejected the connection request.'
  },
  {
    pattern: /SOCKS[45] connection (?:rejected|failed)/i,
    message: 'The SOCKS proxy rejected the connection — check your proxy settings.'
  },
  {
    pattern: /ENOTFOUND|EAI_AGAIN/,
    message: 'FASTO couldn’t find the server. Check the link and your connection.'
  },
  {
    pattern: /ECONNREFUSED/,
    message: 'The server refused the connection. Try again later.'
  },
  {
    pattern: /ECONNRESET|socket hang up/,
    message: 'The connection was interrupted. Try again in a moment.'
  },
  {
    pattern: /ETIMEDOUT|ESOCKETTIMEDOUT/,
    message: 'The connection timed out. Check your network and try again.'
  },
  {
    pattern: /certificate|SSL routines|secure TLS connection/,
    message:
      'The server’s security certificate couldn’t be verified. Check the link or try again later.'
  },
  {
    pattern: /Invalid URL|ERR_INVALID_URL/,
    message: 'That doesn’t look like a valid link.'
  },
  {
    pattern: /(?:Server responded with|Unexpected) status 401\b/,
    message: 'This link requires authentication. Try a direct download link.'
  },
  {
    pattern: /(?:Server responded with|Unexpected) status 403\b/,
    message: 'The server denied access to this file. Check the link or try a new one.'
  },
  {
    pattern: /(?:Server responded with|Unexpected) status 404\b/,
    message: 'The file couldn’t be found. Check the link and try again.'
  },
  {
    pattern: /(?:Server responded with|Unexpected) status 4\d\d\b/,
    message: 'The server rejected the download. Check the link and try again.'
  },
  {
    pattern: /(?:Server responded with|Unexpected) status 5\d\d\b/,
    message: 'The server is having trouble. Try again later.'
  }
]

export function describeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const stripped = raw.replace(IPC_INVOKE_PREFIX, '').replace(NESTED_ERROR_PREFIX, '')

  for (const { pattern, message } of ERROR_HINTS) {
    if (pattern.test(stripped)) return message
  }

  return stripped
}
