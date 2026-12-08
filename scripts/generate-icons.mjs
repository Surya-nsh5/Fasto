import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(process.cwd())
const SVG_PATH = join(ROOT, 'build', 'icon.svg')

function buildIco(entries) {
  const count = entries.length
  const headerSize = 6 + count * 16
  let offset = headerSize
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // Reserved
  header.writeUInt16LE(1, 2) // Icon type
  header.writeUInt16LE(count, 4)

  const dir = Buffer.alloc(count * 16)
  const payloads = []
  entries.forEach(({ size, png }, i) => {
    const dim = size >= 256 ? 0 : size
    const base = i * 16
    dir.writeUInt8(dim, base + 0)
    dir.writeUInt8(dim, base + 1)
    dir.writeUInt8(0, base + 2)
    dir.writeUInt8(0, base + 3)
    dir.writeUInt16LE(1, base + 4) // Planes
    dir.writeUInt16LE(32, base + 6) // BPP
    dir.writeUInt32LE(png.length, base + 8)
    dir.writeUInt32LE(offset, base + 12)
    offset += png.length
    payloads.push(png)
  })
  return Buffer.concat([header, dir, ...payloads])
}

function buildIcns(chunks) {
  const body = []
  let total = 8
  for (const { type, png } of chunks) {
    const len = 8 + png.length
    const hdr = Buffer.alloc(8)
    hdr.write(type, 0, 4, 'ascii')
    hdr.writeUInt32BE(len, 4)
    body.push(hdr, png)
    total += len
  }
  const top = Buffer.alloc(8)
  top.write('icns', 0, 4, 'ascii')
  top.writeUInt32BE(total, 4)
  return Buffer.concat([top, ...body])
}

async function runInsideElectron() {
  const { app, BrowserWindow } = await import('electron')
  await app.whenReady()
  const svg = readFileSync(SVG_PATH, 'utf8')
  const svgB64 = Buffer.from(svg, 'utf8').toString('base64')

  const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
  const rendered = new Map()

  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true }
  })

  for (const size of sizes) {
    win.setContentSize(size, size)
    const html = `<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;"><img src="data:image/svg+xml;base64,${svgB64}" width="${size}" height="${size}" style="display:block;" /></body></html>`
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    await new Promise((r) => setTimeout(r, 80))
    const img = await win.webContents.capturePage()
    rendered.set(size, img.resize({ width: size, height: size }).toPNG())
  }

  writeFileSync(join(ROOT, 'build', 'icon.png'), rendered.get(512))
  writeFileSync(join(ROOT, 'resources', 'icon-dark.png'), rendered.get(512))

  const icoSizes = [16, 24, 32, 48, 64, 128, 256]
  const icoBuf = buildIco(icoSizes.map((size) => ({ size, png: rendered.get(size) })))
  writeFileSync(join(ROOT, 'build', 'icon.ico'), icoBuf)
  writeFileSync(join(ROOT, 'resources', 'icon.ico'), icoBuf)

  writeFileSync(
    join(ROOT, 'build', 'icon.icns'),
    buildIcns([
      { type: 'ic07', png: rendered.get(128) },
      { type: 'ic08', png: rendered.get(256) },
      { type: 'ic09', png: rendered.get(512) },
      { type: 'ic10', png: rendered.get(1024) }
    ])
  )

  console.log('Generated FASTO F blue/white icons cleanly:', [
    'build/icon.png',
    'resources/icon-dark.png',
    'build/icon.ico',
    'build/icon.icns'
  ])
  win.destroy()
  app.quit()
}

runInsideElectron().catch((err) => {
  console.error(err)
  process.exit(1)
})
