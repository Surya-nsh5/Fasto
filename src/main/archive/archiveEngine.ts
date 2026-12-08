import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import koffi from 'koffi'

// Koffi defaults async_stack_size to 128 KiB, which can overflow during deep 7z/zstd/RAR
// decoding or archive indexing. Reserve an 8 MiB async trampoline stack before any library loads.
try {
  koffi.config({ async_stack_size: 8 * 1024 * 1024, async_heap_size: 2 * 1024 * 1024 })
} catch {
  // Ignore if another library was loaded into this process before ArchiveEngine initialized.
}
import type {
  ArchiveCreateOptions,
  ArchiveCreateResult,
  ArchiveDetectResult,
  ArchiveExtractOptions,
  ArchiveExtractResult,
  ArchiveInspection,
  ArchiveRestoreResult,
  ArchiveTestOptions,
  ArchiveTestResult
} from '../../shared/types'

export class ArchiveNativeError extends Error {
  readonly code: string
  readonly existingPaths?: string[]

  constructor(code: string, message: string, existingPaths?: string[]) {
    super(message)
    this.name = 'ArchiveNativeError'
    this.code = code
    this.existingPaths = existingPaths
  }
}

export interface NativeOperationHandle {
  cancel(): void
}

export interface NativeProgressSnapshot {
  processedBytes: number
  totalBytes: number
  stageCode: number
}

interface RawEnvelope<T> {
  ok: boolean
  data?: T
  error?: string
  errorCode?: string
  existingPaths?: string[]
}

interface NativeBindings {
  freeString: (ptr: unknown) => void
  detect: (path: string) => unknown
  inspect: {
    async: (reqJson: string, cb: (err: unknown, ptr: unknown) => void) => void
  }
  test: {
    async: (reqJson: string, progressPtr: Buffer, cb: (err: unknown, ptr: unknown) => void) => void
  }
  extract: {
    async: (reqJson: string, progressPtr: Buffer, cb: (err: unknown, ptr: unknown) => void) => void
  }
  restore: {
    async: (reqJson: string, cb: (err: unknown, ptr: unknown) => void) => void
  }
  pack: {
    async: (reqJson: string, progressPtr: Buffer, cb: (err: unknown, ptr: unknown) => void) => void
  }
}

let cachedBindings: NativeBindings | null = null

function nativeLibFileName(): string {
  if (process.platform === 'win32') return 'fasto_archive.dll'
  if (process.platform === 'darwin') return 'libfasto_archive.dylib'
  return 'libfasto_archive.so'
}

function resolveNativeLibPath(): string {
  const file = nativeLibFileName()
  const candidates: string[] = []
  if (process.resourcesPath) {
    candidates.push(join(process.resourcesPath, 'app.asar.unpacked', 'resources', 'native', file))
    candidates.push(join(process.resourcesPath, 'resources', 'native', file))
  }
  if (process.versions.electron) {
    try {
      const req = createRequire(import.meta.url)
      const electronApp = (req('electron') as { app?: { getAppPath(): string } }).app
      if (electronApp) candidates.push(join(electronApp.getAppPath(), 'resources', 'native', file))
    } catch {
      // Non-Electron fallback
    }
  }
  candidates.push(resolve(process.cwd(), 'resources', 'native', file))
  candidates.push(resolve(process.cwd(), 'native', 'archive-core', 'target', 'release', file))

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  throw new Error(
    `FASTO native archive library (${file}) not found. Searched: ${candidates.join(', ')}`
  )
}

function getBindings(): NativeBindings {
  if (cachedBindings) return cachedBindings
  const libPath = resolveNativeLibPath()
  const lib = koffi.load(libPath)
  cachedBindings = {
    freeString: lib.func('void fasto_archive_free_string(void* ptr)'),
    detect: lib.func('void* fasto_archive_detect(const char* path)'),
    inspect: lib.func('void* fasto_archive_inspect(const char* reqJson)'),
    test: lib.func('void* fasto_archive_test(const char* reqJson, void* progressPtr)'),
    extract: lib.func('void* fasto_archive_extract(const char* reqJson, void* progressPtr)'),
    restore: lib.func('void* fasto_archive_restore(const char* reqJson)'),
    pack: lib.func('void* fasto_archive_pack(const char* reqJson, void* progressPtr)')
  }
  return cachedBindings
}

function consumeJsonPtr<T>(bindings: NativeBindings, ptr: unknown): T {
  try {
    const json = koffi.decode(ptr, 'char', -1) as string
    const env = JSON.parse(json) as RawEnvelope<T>
    if (!env.ok || env.data === undefined) {
      throw new ArchiveNativeError(
        env.errorCode || 'error',
        env.error || 'Archive operation failed',
        env.existingPaths
      )
    }
    return env.data
  } finally {
    bindings.freeString(ptr)
  }
}

function runWithProgress<T>(
  invoke: (buf: Buffer, cb: (err: unknown, ptr: unknown) => void) => void,
  onProgress?: (snap: NativeProgressSnapshot) => void,
  onHandle?: (handle: NativeOperationHandle) => void
): Promise<T> {
  const bindings = getBindings()
  const buf = Buffer.alloc(32)
  const handle: NativeOperationHandle = {
    cancel() {
      buf.writeUInt32LE(1, 16)
    }
  }
  onHandle?.(handle)

  let lastProcessed = -1
  let lastStage = -1
  const timer = onProgress
    ? setInterval(() => {
        const processedBytes = Number(buf.readBigUInt64LE(0))
        const totalBytes = Number(buf.readBigUInt64LE(8))
        const stageCode = buf.readUInt32LE(20)
        if (processedBytes !== lastProcessed || stageCode !== lastStage) {
          lastProcessed = processedBytes
          lastStage = stageCode
          onProgress({ processedBytes, totalBytes, stageCode })
        }
      }, 100)
    : null

  return new Promise<T>((resolvePromise, rejectPromise) => {
    invoke(buf, (err, ptr) => {
      void buf.byteLength // Keep SharedProgress buffer pinned until native call completes
      if (timer) clearInterval(timer)
      if (err) {
        rejectPromise(err)
        return
      }
      try {
        resolvePromise(consumeJsonPtr<T>(bindings, ptr))
      } catch (e) {
        rejectPromise(e)
      }
    })
  })
}

export class ArchiveEngine {
  detectArchive(filePath: string): ArchiveDetectResult {
    const bindings = getBindings()
    const ptr = bindings.detect(filePath)
    return consumeJsonPtr<ArchiveDetectResult>(bindings, ptr)
  }

  inspectArchive(
    archivePath: string,
    options?: {
      password?: string
      outputDir?: string
      keepArchive?: boolean
      keepFreeBytes?: number
    }
  ): Promise<ArchiveInspection> {
    const bindings = getBindings()
    const req = JSON.stringify({
      archivePath,
      password: options?.password,
      outputDir: options?.outputDir,
      keepArchive: options?.keepArchive ?? true,
      keepFreeBytes: options?.keepFreeBytes ?? 0
    })
    return new Promise((resolvePromise, rejectPromise) => {
      bindings.inspect.async(req, (err, ptr) => {
        if (err) return rejectPromise(err)
        try {
          resolvePromise(consumeJsonPtr<ArchiveInspection>(bindings, ptr))
        } catch (e) {
          rejectPromise(e)
        }
      })
    })
  }

  testArchive(
    options: ArchiveTestOptions,
    onProgress?: (snap: NativeProgressSnapshot) => void,
    onHandle?: (handle: NativeOperationHandle) => void
  ): Promise<ArchiveTestResult> {
    const bindings = getBindings()
    const req = JSON.stringify({
      archivePath: options.archivePath,
      password: options.password
    })
    return runWithProgress<ArchiveTestResult>(
      (buf, cb) => bindings.test.async(req, buf, cb),
      onProgress,
      onHandle
    )
  }

  extractArchive(
    options: ArchiveExtractOptions,
    onProgress?: (snap: NativeProgressSnapshot) => void,
    onHandle?: (handle: NativeOperationHandle) => void
  ): Promise<ArchiveExtractResult> {
    const bindings = getBindings()
    const req = JSON.stringify({
      archivePath: options.archivePath,
      outputDir: options.outputDir,
      password: options.password,
      keepArchive: options.keepArchive ?? true,
      verifyFirst: options.verifyFirst ?? false,
      existingMode: options.existingMode ?? 'fail',
      selectedPaths: options.selectedPaths,
      keepFreeBytes: options.keepFreeBytes ?? 0,
      skipDamaged: options.skipDamaged ?? false
    })
    return runWithProgress<ArchiveExtractResult>(
      (buf, cb) => bindings.extract.async(req, buf, cb),
      onProgress,
      onHandle
    )
  }

  createArchive(
    options: ArchiveCreateOptions,
    onProgress?: (snap: NativeProgressSnapshot) => void,
    onHandle?: (handle: NativeOperationHandle) => void
  ): Promise<ArchiveCreateResult> {
    const bindings = getBindings()
    const req = JSON.stringify({
      sourcePaths: options.sourcePaths,
      outputPath: options.outputPath,
      compressionLevel: options.compressionLevel ?? 6,
      keepFreeBytes: options.keepFreeBytes ?? 0
    })
    return runWithProgress<ArchiveCreateResult>(
      (buf, cb) => bindings.pack.async(req, buf, cb),
      onProgress,
      onHandle
    )
  }

  restoreArchive(archivePath: string, outputDir?: string): Promise<ArchiveRestoreResult> {
    const bindings = getBindings()
    const req = JSON.stringify({ archivePath, outputDir })
    return new Promise((resolvePromise, rejectPromise) => {
      bindings.restore.async(req, (err, ptr) => {
        if (err) return rejectPromise(err)
        try {
          resolvePromise(consumeJsonPtr<ArchiveRestoreResult>(bindings, ptr))
        } catch (e) {
          rejectPromise(e)
        }
      })
    })
  }
}
