import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const ELECTRON_EXE = join(
  ROOT,
  'node_modules',
  'electron',
  'dist',
  process.platform === 'win32' ? 'electron.exe' : 'electron'
)

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  return res.json()
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.nextId = 1
    this.pending = new Map()
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res())
      this.ws.addEventListener('error', (e) => rej(e))
    })
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data))
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)))
        else res(msg.result)
      }
    })
  }

  async eval(expression) {
    await this.ready
    const id = this.nextId++
    const p = new Promise((res, rej) => this.pending.set(id, { res, rej }))
    this.ws.send(
      JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: { expression, awaitPromise: true, returnByValue: true }
      })
    )
    const out = await p
    if (out.exceptionDetails) {
      throw new Error(
        out.exceptionDetails.exception?.description ||
          out.exceptionDetails.text ||
          'Renderer evaluation failed'
      )
    }
    return out.result?.value
  }

  close() {
    this.ws.close()
  }
}

async function launchFasto(userDataDir, debugPort) {
  const env = {
    ...process.env,
    FASTO_USER_DATA: userDataDir,
    FASTO_E2E_HIDE_WINDOW: '1',
    FASTO_E2E_INTERFACES:
      'net-a=127.0.0.1=127.0.0.0/8=wifi=wlan0,net-b=127.0.0.1=127.0.0.0/8=ethernet=eth0',
    FASTO_E2E_STREAMS: '4',
    FASTO_E2E_RETRY_BASE_MS: '150'
  }
  const args = [ROOT, `--remote-debugging-port=${debugPort}`]
  if (process.platform === 'linux') args.push('--no-sandbox')
  const child = spawn(ELECTRON_EXE, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })

  let targets = []
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    try {
      const list = await fetchJson(`http://127.0.0.1:${debugPort}/json`)
      targets = list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (targets.length > 0) break
    } catch {
      // Wait for CDP endpoint
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  if (targets.length === 0) {
    child.kill()
    throw new Error('Timed out waiting for FASTO Electron CDP page target')
  }

  const cdp = new CdpClient(targets[0].webSocketDebuggerUrl)
  // Wait until window.fasto and root mount are ready
  const uiDeadline = Date.now() + 15_000
  while (Date.now() < uiDeadline) {
    const ok = await cdp.eval(
      'Boolean(window.fasto && document.querySelector("#root")?.children.length)'
    )
    if (ok) break
    await new Promise((r) => setTimeout(r, 150))
  }
  return { child, cdp }
}

async function waitFor(fn, timeoutMs = 20_000, intervalMs = 150) {
  const deadline = Date.now() + timeoutMs
  let lastErr
  while (Date.now() < deadline) {
    try {
      const val = await fn()
      if (val) return val
    } catch (e) {
      lastErr = e
    }
    await new Promise((r) => setTimeout(r, intervalMs))
  }
  throw lastErr || new Error('Timed out waiting for condition')
}

async function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'fasto-e2e-'))
  const userDataDir = join(workDir, 'userData')
  const dlDir = join(workDir, 'downloads')
  const extractDir = join(workDir, 'extracted')
  const srcArchiveDir = join(workDir, 'archive-src')
  mkdirSync(userDataDir, { recursive: true })
  mkdirSync(dlDir, { recursive: true })
  mkdirSync(extractDir, { recursive: true })
  mkdirSync(srcArchiveDir, { recursive: true })

  // Create test payloads
  const largePayload = Buffer.alloc(2 * 1024 * 1024)
  for (let i = 0; i < largePayload.length; i += 4) largePayload.writeUInt32LE(i, i)
  const largeSha = createHash('sha256').update(largePayload).digest('hex')

  writeFileSync(join(srcArchiveDir, 'readme.txt'), 'FASTO auto-extracted archive payload!')
  const zipPath = join(workDir, 'server-bundle.zip')

  // Build zip using our native ArchiveEngine via koffi before starting HTTP server
  const koffi = (await import('koffi')).default
  const libFile =
    process.platform === 'win32'
      ? 'fasto_archive.dll'
      : process.platform === 'darwin'
        ? 'libfasto_archive.dylib'
        : 'libfasto_archive.so'
  const lib = koffi.load(join(ROOT, 'resources', 'native', libFile))
  const packFn = lib.func('void* fasto_archive_pack(const char* req, void* prog)')
  const freeFn = lib.func('void fasto_archive_free_string(void* ptr)')
  const ptr = packFn(
    JSON.stringify({ sourcePaths: [srcArchiveDir], outputPath: zipPath, compressionLevel: 6 }),
    Buffer.alloc(32)
  )
  const packOut = JSON.parse(koffi.decode(ptr, 'char', -1))
  freeFn(ptr)
  assert.equal(packOut.ok, true)
  const zipBytes = readFileSync(zipPath)

  let flakyHits = 0
  let slowStreamSent = 0
  const server = createServer((req, res) => {
    const urlPath = new URL(req.url || '/', 'http://127.0.0.1').pathname
    if (urlPath === '/large.bin') {
      const range = req.headers.range
      if (range) {
        const match = /^bytes=(\d+)-(\d*)$/.exec(range)
        if (match) {
          const start = Number(match[1])
          const end = match[2]
            ? Math.min(largePayload.length - 1, Number(match[2]))
            : largePayload.length - 1
          res.writeHead(206, {
            'Content-Type': 'application/octet-stream',
            'Content-Length': end - start + 1,
            'Content-Range': `bytes ${start}-${end}/${largePayload.length}`,
            'Accept-Ranges': 'bytes',
            ETag: '"fasto-large-v1"'
          })
          res.end(largePayload.subarray(start, end + 1))
          return
        }
      }
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': largePayload.length,
        'Accept-Ranges': 'bytes',
        ETag: '"fasto-large-v1"'
      })
      res.end(largePayload)
      return
    }

    if (urlPath === '/server-bundle.zip') {
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': zipBytes.length,
        'Accept-Ranges': 'bytes',
        ETag: '"fasto-zip-v1"'
      })
      res.end(zipBytes)
      return
    }

    if (urlPath === '/no-range-405.bin') {
      const payload = Buffer.from('single-stream-no-range-405-ok')
      if (req.headers.range) {
        res.writeHead(405, { 'Content-Type': 'text/plain' })
        res.end('Range not allowed')
        return
      }
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': payload.length,
        ETag: '"no-range-405-v1"'
      })
      res.end(payload)
      return
    }

    if (urlPath === '/range-refused-403.bin') {
      const payload = Buffer.from('auto-downgraded-from-multi-range-403-ok')
      if (req.headers.range) {
        res.writeHead(403, { 'Content-Type': 'text/plain' })
        res.end('Multi-range forbidden')
        return
      }
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': payload.length,
        ETag: '"range-refused-403-v1"'
      })
      res.end(payload)
      return
    }

    if (urlPath === '/flaky.bin') {
      flakyHits++
      if (flakyHits >= 2 && flakyHits <= 3) {
        res.writeHead(503, { 'Content-Type': 'text/plain' })
        res.end('temporary overload')
        return
      }
      const data = Buffer.from('recovered-after-503')
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': data.length,
        ETag: '"fasto-flaky-v1"'
      })
      res.end(data)
      return
    }

    if (urlPath === '/slow.bin') {
      const total = 256 * 1024
      const range = req.headers.range
      const start = range ? Number(/^bytes=(\d+)-/.exec(range)?.[1] || 0) : 0
      res.writeHead(range ? 206 : 200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': total - start,
        ...(range ? { 'Content-Range': `bytes ${start}-${total - 1}/${total}` } : {}),
        'Accept-Ranges': 'bytes',
        ETag: '"fasto-slow-v1"'
      })
      const chunk = Buffer.alloc(32 * 1024, 0x55)
      let pos = start
      const timer = setInterval(() => {
        if (pos >= total) {
          clearInterval(timer)
          res.end()
          return
        }
        const n = Math.min(chunk.length, total - pos)
        res.write(chunk.subarray(0, n))
        pos += n
        slowStreamSent += n
      }, 60)
      req.on('close', () => clearInterval(timer))
      return
    }

    res.writeHead(404)
    res.end()
  })

  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  const baseUrl = `http://127.0.0.1:${port}`

  let app = await launchFasto(userDataDir, 19331)
  try {
    console.log('[1/6] Verifying FASTO UI & horizontal navigation...')
    const navText = await app.cdp.eval(
      `Array.from(document.querySelectorAll('nav button')).map(b => b.textContent.trim()).join('|')`
    )
    assert.ok(navText.includes('Downloads'))
    assert.ok(navText.includes('Archives'))
    assert.ok(navText.includes('History'))
    assert.ok(navText.includes('Task Manager'))
    const settingsLabel = await app.cdp.eval(
      `document.querySelector('button[aria-label="Settings"]')?.getAttribute('aria-label')`
    )
    assert.equal(settingsLabel, 'Settings')
    const docTitle = await app.cdp.eval('document.title')
    assert.equal(docTitle, 'FASTO')

    // Click through every primary destination and verify content renders
    for (const tabLabel of ['Downloads', 'Archives', 'Task Manager', 'History']) {
      const h1 = await app.cdp.eval(`
        (() => {
          const btn = Array.from(document.querySelectorAll('nav button')).find(b => b.textContent.includes(${JSON.stringify(tabLabel)}));
          btn?.click();
          return new Promise(r => setTimeout(() => r(document.querySelector('h1')?.textContent || document.body.innerText.slice(0, 80)), 50));
        })()
      `)
      assert.ok(h1 && h1.length > 0, `Tab ${tabLabel} failed to render content`)
    }

    // Settings lives in the header utilities rather than the primary nav.
    const settingsH1 = await app.cdp.eval(`
      (() => {
        document.querySelector('button[aria-label="Settings"]')?.click();
        return new Promise(r => setTimeout(() => r(document.querySelector('h1')?.textContent || document.body.innerText.slice(0, 80)), 50));
      })()
    `)
    assert.ok(settingsH1 && settingsH1.length > 0, 'Settings failed to render content')

    console.log('[2/6] Verifying storage overview...')
    const storage = await app.cdp.eval('window.fasto.storageOverview()')
    assert.ok(storage.downloadsDir)
    assert.ok(storage.tempDir)

    console.log('[3/6] Verifying multi-connection HTTP Range download (2 MiB)...')
    const probeLarge = await app.cdp.eval(
      `window.fasto.probeUrl(${JSON.stringify(`${baseUrl}/large.bin`)})`
    )
    assert.equal(probeLarge.supportsRanges, true)
    assert.equal(probeLarge.totalBytes, largePayload.length)

    const largeId = await app.cdp.eval(`
      window.fasto.startDownload({
        kind: 'http',
        url: ${JSON.stringify(probeLarge.finalUrl)},
        requestedUrl: ${JSON.stringify(probeLarge.requestedUrl)},
        destinationDir: ${JSON.stringify(dlDir)},
        suggestedFileName: 'large.bin',
        totalBytes: ${probeLarge.totalBytes},
        supportsRanges: true,
        interfaceIds: ['net-a'],
        etag: ${JSON.stringify(probeLarge.etag)},
        lastModified: null
      })
    `)
    await waitFor(async () => {
      const hist = await app.cdp.eval('window.fasto.listHistory()')
      return hist.find((h) => h.id === largeId)
    })
    const gotSha = createHash('sha256')
      .update(readFileSync(join(dlDir, 'large.bin')))
      .digest('hex')
    assert.equal(gotSha, largeSha)

    console.log('[4/6] Verifying HTTP 503 retry recovery...')
    const probeFlaky = await app.cdp.eval(
      `window.fasto.probeUrl(${JSON.stringify(`${baseUrl}/flaky.bin`)})`
    )
    const flakyId = await app.cdp.eval(`
      window.fasto.startDownload({
        kind: 'http',
        url: ${JSON.stringify(probeFlaky.finalUrl)},
        destinationDir: ${JSON.stringify(dlDir)},
        suggestedFileName: 'flaky.bin',
        totalBytes: 19,
        supportsRanges: false,
        interfaceIds: ['net-a'],
        etag: '"fasto-flaky-v1"',
        lastModified: null
      })
    `)
    await waitFor(async () => {
      const hist = await app.cdp.eval('window.fasto.listHistory()')
      return hist.find((h) => h.id === flakyId)
    })
    assert.equal(readFileSync(join(dlDir, 'flaky.bin'), 'utf8'), 'recovered-after-503')

    console.log(
      '[5/6] Verifying archive download -> auto-detect -> auto-extract -> Task Manager...'
    )
    const probeZip = await app.cdp.eval(
      `window.fasto.probeUrl(${JSON.stringify(`${baseUrl}/server-bundle.zip`)})`
    )
    const zipDlId = await app.cdp.eval(`
      window.fasto.startDownload({
        kind: 'http',
        url: ${JSON.stringify(probeZip.finalUrl)},
        destinationDir: ${JSON.stringify(dlDir)},
        suggestedFileName: 'server-bundle.zip',
        totalBytes: ${zipBytes.length},
        supportsRanges: true,
        interfaceIds: ['net-a'],
        etag: ${JSON.stringify(probeZip.etag)},
        lastModified: null,
        autoExtract: {
          enabled: true,
          outputDir: ${JSON.stringify(extractDir)},
          verifyFirst: true,
          keepArchive: true
        }
      })
    `)
    try {
      await waitFor(async () => {
        const hist = await app.cdp.eval('window.fasto.listTaskHistory()')
        return hist.find(
          (t) =>
            t.kind === 'archive-extract' && t.parentTaskId === zipDlId && t.status === 'completed'
        )
      }, 10_000)
    } catch (err) {
      const diag = await app.cdp.eval(`
        Promise.all([
          window.fasto.listTasks(),
          window.fasto.listTaskHistory(),
          window.fasto.listHistory()
        ]).then(([tasks, taskHist, dlHist]) => ({ tasks, taskHist, dlHist }))
      `)
      console.error('STEP 5 DIAG:', JSON.stringify(diag, null, 2))
      const logPath = join(userDataDir, 'logs', 'fasto.log')
      if (existsSync(logPath))
        console.error('LOG TAIL:\n' + readFileSync(logPath, 'utf8').slice(-2000))
      throw err
    }
    assert.equal(
      readFileSync(join(extractDir, 'readme.txt'), 'utf8'),
      'FASTO auto-extracted archive payload!'
    )

    console.log('[6/6] Verifying pause & restart recovery...')
    const slowId = await app.cdp.eval(`
      window.fasto.startDownload({
        kind: 'http',
        url: ${JSON.stringify(`${baseUrl}/slow.bin`)},
        destinationDir: ${JSON.stringify(dlDir)},
        suggestedFileName: 'slow.bin',
        totalBytes: ${256 * 1024},
        supportsRanges: true,
        interfaceIds: ['net-a'],
        etag: '"fasto-slow-v1"',
        lastModified: null
      })
    `)
    await waitFor(() => slowStreamSent > 0)
    await app.cdp.eval(`window.fasto.pauseTask(${JSON.stringify(slowId)})`)
    await waitFor(async () => {
      const tasks = await app.cdp.eval('window.fasto.listTasks()')
      const slow = tasks.find((t) => t.id === slowId)
      return slow && slow.status === 'paused'
    })
    app.cdp.close()
    app.child.kill()
    await new Promise((r) => setTimeout(r, 800))

    // Relaunch FASTO against same userDataDir and verify task recovery + completion!
    app = await launchFasto(userDataDir, 19332)
    const foundSlow = await waitFor(async () => {
      const recovered = await app.cdp.eval('window.fasto.listTasks()')
      return recovered.find((t) => t.id === slowId)
    })
    assert.ok(foundSlow, 'Paused download task should recover after restart')
    await app.cdp.eval(`window.fasto.resumeTask(${JSON.stringify(slowId)})`)
    await waitFor(async () => {
      const hist = await app.cdp.eval('window.fasto.listHistory()')
      return hist.find((h) => h.id === slowId)
    })
    assert.equal(readFileSync(join(dlDir, 'slow.bin')).length, 256 * 1024)

    // Verify no leftover .fasto-dl files remain
    assert.equal(existsSync(join(dlDir, 'large.bin.fasto-dl')), false)
    assert.equal(existsSync(join(dlDir, 'slow.bin.fasto-dl')), false)

    console.log('[7/7] Verifying ZIP pause, restart checkpoint persistence & resume...')
    const batchSrc = join(workDir, 'batch-pack-src')
    mkdirSync(batchSrc, { recursive: true })
    const fileCount = 140
    for (let i = 0; i < fileCount; i++) {
      writeFileSync(
        join(batchSrc, `part-${String(i).padStart(3, '0')}.bin`),
        Buffer.alloc(256 * 1024, (i % 200) + 1)
      )
    }
    const batchZip = join(workDir, 'batch-pause.zip')
    const createId = await app.cdp.eval(`
      window.fasto.createArchive({
        sourcePaths: [${JSON.stringify(batchSrc)}],
        outputPath: ${JSON.stringify(batchZip)},
        compressionLevel: 1
      })
    `)
    await waitFor(async () => {
      const hist = await app.cdp.eval('window.fasto.listTaskHistory()')
      return hist.find((t) => t.id === createId && t.status === 'completed')
    }, 30_000)

    const batchOut = join(workDir, 'batch-pause-out')
    const pauseExtractId = await app.cdp.eval(`
      window.fasto.extractArchive({
        archivePath: ${JSON.stringify(batchZip)},
        outputDir: ${JSON.stringify(batchOut)},
        keepArchive: true
      })
    `)
    await waitFor(async () => {
      const tasks = await app.cdp.eval('window.fasto.listTasks()')
      const t = tasks.find((x) => x.id === pauseExtractId)
      return t && (t.status === 'running' || t.status === 'paused' || t.status === 'completed')
    })
    await app.cdp.eval(`window.fasto.pauseTask(${JSON.stringify(pauseExtractId)})`)
    await waitFor(async () => {
      const tasks = await app.cdp.eval('window.fasto.listTasks()')
      const t = tasks.find((x) => x.id === pauseExtractId)
      if (t && t.status === 'paused') return t
      const hist = await app.cdp.eval('window.fasto.listTaskHistory()')
      return hist.find((x) => x.id === pauseExtractId && x.status === 'completed')
    }, 20_000)

    const beforeRestartTask = (await app.cdp.eval('window.fasto.listTasks()')).find(
      (x) => x.id === pauseExtractId
    )
    if (beforeRestartTask && beforeRestartTask.status === 'paused') {
      assert.ok(beforeRestartTask.checkpointPath, 'Checkpoint path recorded on paused task')
      assert.ok(existsSync(beforeRestartTask.checkpointPath), 'Checkpoint JSON written on disk')
      app.cdp.close()
      app.child.kill()
      await new Promise((r) => setTimeout(r, 800))

      app = await launchFasto(userDataDir, 19333)
      const restoredTask = await waitFor(async () => {
        const tasks = await app.cdp.eval('window.fasto.listTasks()')
        return tasks.find((x) => x.id === pauseExtractId && x.status === 'paused')
      })
      assert.ok(restoredTask, 'Paused extraction should recover after restart')
      await app.cdp.eval(`window.fasto.resumeTask(${JSON.stringify(pauseExtractId)})`)
      await waitFor(async () => {
        const hist = await app.cdp.eval('window.fasto.listTaskHistory()')
        return hist.find((t) => t.id === pauseExtractId && t.status === 'completed')
      }, 25_000)
    }
    assert.equal(existsSync(join(batchOut, 'part-000.bin')), true)
    assert.equal(existsSync(join(batchOut, `part-${fileCount - 1}.bin`)), true)

    console.log('[8/8] Verifying single-connection fallback & Wi-Fi/LAN notice...')
    const probe405 = await app.cdp.eval(
      `window.fasto.probeUrl(${JSON.stringify(`${baseUrl}/no-range-405.bin`)})`
    )
    assert.equal(probe405.kind, 'http')
    assert.equal(probe405.supportsRanges, false)
    assert.equal(probe405.totalBytes, Buffer.from('single-stream-no-range-405-ok').length)

    const noRangeId = await app.cdp.eval(`
      window.fasto.startDownload({
        kind: 'http',
        url: ${JSON.stringify(`${baseUrl}/no-range-405.bin`)},
        destinationDir: ${JSON.stringify(dlDir)},
        suggestedFileName: 'no-range-405.bin',
        totalBytes: ${Buffer.from('single-stream-no-range-405-ok').length},
        supportsRanges: false,
        interfaceIds: ['net-a', 'net-b'],
        etag: null,
        lastModified: null
      })
    `)
    const noRangeHist = await waitFor(async () => {
      const hist = await app.cdp.eval('window.fasto.listHistory()')
      return hist.find((h) => h.id === noRangeId)
    })
    assert.ok(noRangeHist, 'Single-stream 405-fallback download should finish')
    assert.equal(
      readFileSync(join(dlDir, 'no-range-405.bin'), 'utf8'),
      'single-stream-no-range-405-ok'
    )

    const downgradeId = await app.cdp.eval(`
      window.fasto.startDownload({
        kind: 'http',
        url: ${JSON.stringify(`${baseUrl}/range-refused-403.bin`)},
        destinationDir: ${JSON.stringify(dlDir)},
        suggestedFileName: 'range-refused-403.bin',
        totalBytes: ${Buffer.from('auto-downgraded-from-multi-range-403-ok').length},
        supportsRanges: true,
        interfaceIds: ['net-a', 'net-b'],
        etag: null,
        lastModified: null
      })
    `)
    const downgradeHist = await waitFor(async () => {
      const hist = await app.cdp.eval('window.fasto.listHistory()')
      return hist.find((h) => h.id === downgradeId)
    }, 15_000)
    assert.ok(downgradeHist, 'Download downgraded from multi-Range 403 should succeed')
    assert.equal(
      readFileSync(join(dlDir, 'range-refused-403.bin'), 'utf8'),
      'auto-downgraded-from-multi-range-403-ok'
    )
    console.log('ALL FASTO ELECTRON E2E INTEGRATION CHECKS PASSED!')
  } catch (err) {
    console.error('INTEGRATION TEST ERROR:', err)
    throw err
  } finally {
    try {
      app.cdp.close()
    } catch {
      // ignore CDP close error on teardown
    }
    try {
      app.child.kill()
      await new Promise((r) => setTimeout(r, 800))
    } catch {
      // ignore child kill error on teardown
    }
    server.close()
    try {
      rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
    } catch {
      // ignore temp cleanup lock on Windows
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
