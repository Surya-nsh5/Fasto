// Boundary-rule tests: untrusted names, links and log text.
// Run with: npm run test:security
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseContentDispositionFilename } from '../src/main/download/contentDisposition.ts'
import { redactSecrets, safeHttpUrl, sanitizeFileName } from '../src/shared/security.ts'

describe('sanitizeFileName', () => {
  const noSeparators = (name: string): void => {
    assert.ok(!name.includes('/'), `"${name}" still has a /`)
    assert.ok(!name.includes('\\'), `"${name}" still has a \\`)
    // eslint-disable-next-line no-control-regex -- checking for control characters is the point
    assert.ok(!/[\x00-\x1f\x7f]/.test(name), `"${name}" still has a control character`)
  }

  it('keeps a server name to one path component', () => {
    for (const hostile of [
      '../../etc/passwd',
      '..\\..\\windows\\system32\\cmd.exe',
      '/etc/shadow',
      'C:\\Users\\me\\.ssh\\authorized_keys',
      'file.txt:stream',
      'nul\u0000byte'
    ]) {
      noSeparators(sanitizeFileName(hostile))
    }
  })

  it('never returns a traversal name or an empty name', () => {
    assert.equal(sanitizeFileName(''), 'download')
    assert.equal(sanitizeFileName('.'), 'download')
    assert.equal(sanitizeFileName('..'), 'download')
    assert.notEqual(sanitizeFileName('../..'), '..')
  })

  it('strips a Content-Disposition filename down to one component', () => {
    const parsed = parseContentDispositionFilename('attachment; filename="../../evil.sh"')
    assert.equal(parsed, '../../evil.sh')
    noSeparators(sanitizeFileName(parsed!))
  })

  if (process.platform === 'win32') {
    it('avoids Windows device names and trailing dots', () => {
      assert.ok(sanitizeFileName('CON.txt').startsWith('_'))
      assert.equal(sanitizeFileName('report. '), 'report')
    })
  }
})

describe('safeHttpUrl', () => {
  it('accepts http and https, including local hosts', () => {
    assert.equal(safeHttpUrl('https://example.com/a?b=1')?.href, 'https://example.com/a?b=1')
    assert.equal(safeHttpUrl('http://127.0.0.1:8080/file')?.host, '127.0.0.1:8080')
    assert.equal(safeHttpUrl('[::1]', 'http://[::1]:9000/x')?.hostname, '[::1]')
  })

  it('rejects every other scheme', () => {
    for (const bad of [
      'file:///C:/Windows/win.ini',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'ftp://example.com/x',
      'ms-settings:network-status',
      'not a url'
    ]) {
      assert.equal(safeHttpUrl(bad), null, bad)
    }
  })

  it('rejects a redirect that leaves http(s)', () => {
    assert.equal(safeHttpUrl('file:///etc/passwd', 'https://example.com/'), null)
    assert.equal(
      safeHttpUrl('/next', 'https://example.com/dir/file')?.href,
      'https://example.com/next'
    )
  })
})

describe('redactSecrets', () => {
  it('removes token-like query values but keeps the rest of the URL', () => {
    const out = redactSecrets('GET https://cdn.test/a.iso?token=abc123&sig=deadbeef&ok=1 failed')
    assert.ok(!out.includes('abc123'))
    assert.ok(!out.includes('deadbeef'))
    assert.ok(out.includes('ok=1'))
    assert.ok(out.includes('cdn.test'))
  })

  it('removes auth and cookie headers and bearer tokens', () => {
    for (const line of [
      'Authorization: Bearer abcdefgh12345678',
      'Cookie: session=verysecret; theme=dark',
      'Set-Cookie: sid=verysecret',
      'proxy-authorization: Basic dXNlcjpwYXNz'
    ]) {
      const out = redactSecrets(line)
      assert.ok(!/verysecret|abcdefgh12345678|dXNlcjpwYXNz/.test(out), out)
      assert.ok(out.includes('[redacted]'), out)
    }
  })

  it('removes userinfo from URLs', () => {
    const out = redactSecrets('https://user:pass@example.com/file')
    assert.ok(!out.includes('user:pass'))
    assert.ok(out.includes('example.com'))
  })
})
