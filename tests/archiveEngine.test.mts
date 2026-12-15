import assert from 'node:assert/strict'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { ArchiveEngine, ArchiveNativeError } from '../src/main/archive/archiveEngine.ts'

const CORE_FIXTURES = resolve(process.cwd(), 'native', 'archive-core', 'src', 'archive', 'fixtures')

describe('FASTO Native Archive Engine (in-process koffi)', () => {
  let workDir: string
  let engine: ArchiveEngine

  before(() => {
    workDir = mkdtempSync(join(tmpdir(), 'fasto-archive-test-'))
    engine = new ArchiveEngine()
  })

  after(() => {
    rmSync(workDir, { recursive: true, force: true })
  })

  it('creates a ZIP archive (batch multi-source) and verifies/inspects/extracts it', async () => {
    const srcDir = join(workDir, 'src-batch')
    const subDir = join(srcDir, 'nested')
    mkdirSync(subDir, { recursive: true })
    const fileA = join(srcDir, 'hello.txt')
    const fileB = join(subDir, 'data.bin')
    const standalone = join(workDir, 'extra.log')

    writeFileSync(fileA, 'Hello FASTO unified archive engine!\n'.repeat(20))
    writeFileSync(fileB, Buffer.alloc(64 * 1024, 0x42))
    writeFileSync(standalone, 'standalone file content')

    const outZip = join(workDir, 'bundle.zip')
    const packRes = await engine.createArchive({
      sourcePaths: [srcDir, standalone],
      outputPath: outZip,
      compressionLevel: 6
    })
    assert.equal(packRes.outputPath, outZip)
    assert.equal(packRes.files, 3)
    assert.ok(packRes.archiveSizeBytes > 0)

    const det = engine.detectArchive(outZip)
    assert.equal(det.isArchive, true)
    assert.equal(det.strictArchive, true)
    assert.equal(det.format, 'zip')

    const inspect = await engine.inspectArchive(outZip)
    assert.equal(inspect.format, 'zip')
    assert.equal(inspect.entryCount, 5) // src-batch/, nested/, hello.txt, data.bin, extra.log
    assert.ok(inspect.entries.some((e) => e.path.endsWith('hello.txt')))
    assert.ok(inspect.entries.some((e) => e.path.endsWith('extra.log')))

    const testRes = await engine.testArchive({ archivePath: outZip })
    assert.equal(testRes.format, 'zip')
    assert.equal(testRes.entryCount, 5)

    const extractOut = join(workDir, 'extracted-full')
    const extRes = await engine.extractArchive({
      archivePath: outZip,
      outputDir: extractOut,
      keepArchive: true,
      verifyFirst: true
    })
    assert.equal(extRes.status, 'completed')
    assert.equal(existsSync(outZip), true)
    assert.equal(
      readFileSync(join(extractOut, 'src-batch', 'hello.txt'), 'utf8'),
      'Hello FASTO unified archive engine!\n'.repeat(20)
    )
    assert.equal(readFileSync(join(extractOut, 'extra.log'), 'utf8'), 'standalone file content')
  })

  it('supports Store (level 0) creation and selective extraction', async () => {
    const srcFolder = join(workDir, 'store-src')
    mkdirSync(srcFolder, { recursive: true })
    writeFileSync(join(srcFolder, 'keep.txt'), 'keep me')
    writeFileSync(join(srcFolder, 'skip.txt'), 'skip me')

    const storeZip = join(workDir, 'store.zip')
    const res = await engine.createArchive({
      sourcePaths: [srcFolder],
      outputPath: storeZip,
      compressionLevel: 0
    })
    assert.equal(res.files, 2)

    const selectiveOut = join(workDir, 'selective-out')
    await engine.extractArchive({
      archivePath: storeZip,
      outputDir: selectiveOut,
      selectedPaths: ['keep.txt'],
      keepArchive: true
    })
    assert.equal(readFileSync(join(selectiveOut, 'keep.txt'), 'utf8'), 'keep me')
    assert.equal(existsSync(join(selectiveOut, 'skip.txt')), false)
  })

  it('handles existing-file conflicts (fail, skip, rename, replace)', async () => {
    const src = join(workDir, 'conflict-src')
    mkdirSync(src, { recursive: true })
    writeFileSync(join(src, 'item.txt'), 'new-version')
    const zipPath = join(workDir, 'conflict.zip')
    await engine.createArchive({ sourcePaths: [src], outputPath: zipPath, compressionLevel: 1 })

    const outDir = join(workDir, 'conflict-out')
    mkdirSync(outDir, { recursive: true })
    writeFileSync(join(outDir, 'item.txt'), 'old-version')

    // 1. fail mode
    await assert.rejects(
      () =>
        engine.extractArchive({
          archivePath: zipPath,
          outputDir: outDir,
          existingMode: 'fail'
        }),
      (err: unknown) => err instanceof ArchiveNativeError && err.code === 'existing_files'
    )
    assert.equal(readFileSync(join(outDir, 'item.txt'), 'utf8'), 'old-version')

    // 2. skip mode
    await engine.extractArchive({
      archivePath: zipPath,
      outputDir: outDir,
      existingMode: 'skip'
    })
    assert.equal(readFileSync(join(outDir, 'item.txt'), 'utf8'), 'old-version')

    // 3. rename mode (keep both)
    await engine.extractArchive({
      archivePath: zipPath,
      outputDir: outDir,
      existingMode: 'rename'
    })
    assert.equal(readFileSync(join(outDir, 'item.txt'), 'utf8'), 'old-version')
    assert.equal(readFileSync(join(outDir, 'item (2).txt'), 'utf8'), 'new-version')

    // 4. replace mode
    await engine.extractArchive({
      archivePath: zipPath,
      outputDir: outDir,
      existingMode: 'replace'
    })
    assert.equal(readFileSync(join(outDir, 'item.txt'), 'utf8'), 'new-version')
  })

  it('rejects corrupted archives and non-archive files safely', async () => {
    const badZip = join(workDir, 'corrupt.zip')
    writeFileSync(badZip, 'PK\x03\x04corrupted-garbage-bytes')
    const detBad = engine.detectArchive(badZip)
    assert.equal(detBad.isArchive, false)

    await assert.rejects(() => engine.inspectArchive(badZip))

    const plainText = join(workDir, 'notes.txt')
    writeFileSync(plainText, 'not an archive')
    assert.equal(engine.detectArchive(plainText).isArchive, false)
  })

  it('rejects insufficient disk space gracefully', async () => {
    const src = join(workDir, 'space-src')
    mkdirSync(src, { recursive: true })
    writeFileSync(join(src, 'a.txt'), 'hello')
    const zipPath = join(workDir, 'space.zip')
    await engine.createArchive({ sourcePaths: [src], outputPath: zipPath, compressionLevel: 1 })

    await assert.rejects(
      () =>
        engine.extractArchive({
          archivePath: zipPath,
          outputDir: join(workDir, 'space-out'),
          keepFreeBytes: Number.MAX_SAFE_INTEGER - 1024
        }),
      (err: unknown) => err instanceof ArchiveNativeError && err.code === 'no_space'
    )
  })

  it('detects, extracts, and verifies 7z, tar.zst, and password-protected archives', async () => {
    const tarZst = join(CORE_FIXTURES, 'zst', 'zst-one.tar.zst')
    const badZst = join(CORE_FIXTURES, 'zst', 'zst-bad-check.tar.zst')
    const sevenZ = join(CORE_FIXTURES, '7z', 'solid-lzma2.7z')
    const enc7z = join(CORE_FIXTURES, '7z', 'encrypted.7z')

    const dZst = engine.detectArchive(tarZst)
    assert.equal(dZst.isArchive, true)
    assert.equal(dZst.format, 'tar.zst')
    const outZst = join(workDir, 'tarzst-out')
    await engine.extractArchive({ archivePath: tarZst, outputDir: outZst, keepArchive: true })
    assert.ok(existsSync(outZst))

    // Integrity check fails cleanly on corrupt checksum
    await assert.rejects(() => engine.testArchive({ archivePath: badZst }))

    const d7z = engine.detectArchive(sevenZ)
    assert.equal(d7z.isArchive, true)
    assert.equal(d7z.format, '7z')
    const out7z = join(workDir, '7z-out')
    await engine.extractArchive({ archivePath: sevenZ, outputDir: out7z, keepArchive: true })
    assert.ok(existsSync(join(out7z, 'game', 'c.txt')))

    // Password-protected 7z: reject missing/wrong password, extract cleanly with 'fixture'
    const copy7z = join(workDir, 'enc.7z')
    copyFileSync(enc7z, copy7z)
    await assert.rejects(
      () =>
        engine.extractArchive({
          archivePath: copy7z,
          outputDir: join(workDir, 'enc-wrong'),
          password: 'wrong-password'
        }),
      (err: unknown) =>
        err instanceof ArchiveNativeError &&
        (err.code === 'password_needed' || err.code === 'wrong_password' || err.code === 'damaged')
    )
    const encOut = join(workDir, 'enc-right')
    const encRes = await engine.extractArchive({
      archivePath: copy7z,
      outputDir: encOut,
      password: 'fixture',
      keepArchive: true
    })
    assert.equal(encRes.status, 'completed')
    assert.ok(existsSync(join(encOut, 'game', 'text.txt')))
  })

  it('refuses entries that would escape the destination (ZIP slip)', async () => {
    const zipPath = join(workDir, 'slip.zip')
    writeFileSync(
      zipPath,
      storedZip([
        { name: '../fasto-escape.txt', data: Buffer.from('escaped') },
        { name: 'nested/ok.txt', data: Buffer.from('fine') }
      ])
    )
    const out = join(workDir, 'slip-out')
    mkdirSync(out, { recursive: true })

    await assert.rejects(() => engine.inspectArchive(zipPath))
    await assert.rejects(() =>
      engine.extractArchive({ archivePath: zipPath, outputDir: out, keepArchive: true })
    )

    assert.equal(existsSync(join(workDir, 'fasto-escape.txt')), false)
    assert.equal(existsSync(join(out, 'fasto-escape.txt')), false)
    assert.equal(existsSync(join(out, 'nested', 'ok.txt')), false)
  })

  it('pauses a multi-file ZIP extraction and resumes with continuous byte progress', async () => {
    const sampleBufs = Array.from({ length: 5 }, (_, k) => Buffer.alloc(64 * 1024, k + 1))
    const entries = Array.from({ length: 1400 }, (_, i) => ({
      name: `batch/sub-${i % 10}/file-${String(i).padStart(4, '0')}.bin`,
      data: sampleBufs[i % sampleBufs.length]
    }))
    const zipPath = join(workDir, 'pause-resume.zip')
    writeFileSync(zipPath, storedZip(entries))

    const out = join(workDir, 'pause-resume-out')
    let pausedTriggered = false
    let activeHandle: { cancel(): void } | undefined
    const firstRun = await engine.extractArchive(
      { archivePath: zipPath, outputDir: out, keepArchive: true },
      (snap) => {
        if (!pausedTriggered && snap.processedBytes >= 64 * 1024 && activeHandle) {
          pausedTriggered = true
          activeHandle.cancel()
        }
      },
      (handle) => {
        activeHandle = handle
        // Trigger fast pause on first progress pulse
        setTimeout(() => {
          if (!pausedTriggered) {
            pausedTriggered = true
            handle.cancel()
          }
        }, 5)
      }
    )

    assert.equal(firstRun.status, 'paused')
    assert.ok(firstRun.totalBytes > 0)
    assert.ok(existsSync(zipPath), 'source zip must remain intact')
    assert.ok(existsSync(`${zipPath}.fasto`), 'checkpoint journal should exist while paused')

    const inspectPaused = await engine.inspectArchive(zipPath, { outputDir: out })
    assert.equal(inspectPaused.state, 'resuming')
    assert.ok((inspectPaused.originalTotalBytes ?? 0) >= firstRun.totalBytes)

    const secondRun = await engine.extractArchive({
      archivePath: zipPath,
      outputDir: out,
      keepArchive: true
    })
    assert.equal(secondRun.status, 'completed')
    assert.equal(secondRun.totalBytes, firstRun.totalBytes)
    assert.equal(secondRun.processedBytes, firstRun.totalBytes)
    assert.equal(existsSync(`${zipPath}.fasto`), false, 'journal cleaned up on completion')
    for (const sampleIdx of [0, 500, 1399]) {
      const sample = entries[sampleIdx]
      assert.deepEqual(readFileSync(join(out, sample.name)), sample.data)
    }
  })

  it('restores a paused in-place ZIP archive back into a valid complete archive', async () => {
    const sampleBufs = Array.from({ length: 5 }, (_, k) => Buffer.alloc(64 * 1024, k + 11))
    const entries = Array.from({ length: 1200 }, (_, i) => ({
      name: `restore-set/item-${String(i).padStart(4, '0')}.dat`,
      data: sampleBufs[i % sampleBufs.length]
    }))
    const zipPath = join(workDir, 'restore-inplace.zip')
    writeFileSync(zipPath, storedZip(entries))

    const out = join(workDir, 'restore-inplace-out')
    let cancelled = false
    let activeHandle: { cancel(): void } | undefined
    const paused = await engine.extractArchive(
      { archivePath: zipPath, outputDir: out, keepArchive: false },
      (snap) => {
        if (!cancelled && snap.processedBytes >= 64 * 1024 && activeHandle) {
          cancelled = true
          activeHandle.cancel()
        }
      },
      (handle) => {
        activeHandle = handle
        setTimeout(() => {
          if (!cancelled) {
            cancelled = true
            handle.cancel()
          }
        }, 5)
      }
    )
    assert.equal(paused.status, 'paused')

    const restored = await engine.restoreArchive(zipPath, out)
    assert.equal(restored.format, 'zip')
    assert.equal(existsSync(`${zipPath}.fasto`), false)
    assert.equal(existsSync(zipPath), true)

    // Restored ZIP must still pass integrity check cleanly
    const verify = await engine.testArchive({ archivePath: zipPath })
    assert.equal(verify.format, 'zip')
    assert.equal(verify.entryCount, entries.length)
  })

  it('rejects corrupted ZIP payloads without marking extraction completed', async () => {
    const rawZip = storedZip([{ name: 'good.txt', data: Buffer.from('original untampered text!') }])
    // Corrupt last byte of payload (located right before central directory)
    const centralSigOffset = rawZip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
    assert.ok(centralSigOffset > 10)
    rawZip[centralSigOffset - 2] ^= 0xff

    const corruptPath = join(workDir, 'corrupt.zip')
    writeFileSync(corruptPath, rawZip)
    const out = join(workDir, 'corrupt-out')

    await assert.rejects(() =>
      engine.extractArchive({ archivePath: corruptPath, outputDir: out, keepArchive: true })
    )
    assert.equal(existsSync(join(out, 'good.txt')), false)
  })
})

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(data: Buffer): number {
  let c = 0xffffffff
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** A minimal stored (uncompressed) ZIP, for adversarial entry names the packer would never
 * produce itself. */
function storedZip(entries: { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const crc = crc32(entry.data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(entry.data.length, 18)
    local.writeUInt32LE(entry.data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    locals.push(local, name, entry.data)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(entry.data.length, 20)
    central.writeUInt32LE(entry.data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, name)

    offset += local.length + name.length + entry.data.length
  }
  const centralDir = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralDir.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralDir, eocd])
}
