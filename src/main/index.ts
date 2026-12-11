import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, Menu, nativeImage, nativeTheme, shell, Tray } from 'electron'
import { join } from 'path'
import icon from '../../resources/icon-dark.png?asset'
import iconIco from '../../resources/icon.ico?asset'
import { keepsRunningForBrowser, startBridge } from './browserBridge'
import type { DownloadManager } from './download/downloadManager'
import type { NetworkMonitor } from './network/interfaces'
import { registerIpcHandlers } from './ipc/handlers'
import { flushLogs, logger } from './logger'
import { showNotification } from './notifications'
import { acceptedLink, bringForward, linkFromArgs, offerLink } from './openLinks'
import {
  loadSettings,
  loadThemeSource,
  migrateLegacyNetworkPreferences,
  sealProxyPasswords
} from './settings'
import { ensureStorageLayout } from './storage/storageManager'
import type { TaskManager } from './tasks/taskManager'
import { testKnobs } from './testKnobs'

app.setName('FASTO')

if (testKnobs.userDataDir) app.setPath('userData', testKnobs.userDataDir)

if (!app.requestSingleInstanceLock()) app.exit(0)

let mainWindow: BrowserWindow | null = null
let downloadManager: DownloadManager | null = null
let taskManager: TaskManager | null = null
let networkMonitor: NetworkMonitor | null = null
let quitAfterSuspending = false
let tray: Tray | null = null
let isQuitting = false
let hasShownTrayNotification = false

function ensureTray(): Tray {
  if (tray && !tray.isDestroyed()) return tray
  tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }))
  tray.setToolTip('FASTO')
  tray.on('click', () => bringForward(ensureWindow()))
  tray.on('double-click', () => bringForward(ensureWindow()))
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open FASTO', click: () => bringForward(ensureWindow()) },
      { type: 'separator' },
      {
        label: 'Quit FASTO',
        click: () => {
          isQuitting = true
          app.quit()
        }
      }
    ])
  )
  return tray
}

function ensureWindow(): BrowserWindow {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow()
  return mainWindow as BrowserWindow
}

function offer(candidate: string): void {
  const link = acceptedLink(candidate)
  if (!link) return
  offerLink({ url: link }, app.isReady() ? ensureWindow() : null)
}

app.on('second-instance', (_event, argv) => {
  const link = linkFromArgs(argv)
  if (link) return offer(link)
  bringForward(ensureWindow())
})

app.on('open-url', (event, url) => {
  event.preventDefault()
  offer(url)
})

app.on('open-file', (event, path) => {
  event.preventDefault()
  offer(path)
})

const launchLink = linkFromArgs(process.argv)
if (launchLink) offer(launchLink)

function titleBarOverlay(): Electron.TitleBarOverlayOptions {
  const dark = nativeTheme.shouldUseDarkColors
  return {
    color: dark ? '#0f1012' : '#f7f7f8',
    symbolColor: dark ? '#f2f2f3' : '#1a1b1e',
    height: 44
  }
}

function resolveWindowIconPath(): string {
  return process.platform === 'win32' ? iconIco : icon
}

function createWindow(): void {
  const winIconPath = resolveWindowIconPath()
  const winIconImage = nativeImage.createFromPath(winIconPath)
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 840,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    title: 'FASTO',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f1012' : '#f7f7f8',
    ...(process.platform !== 'darwin'
      ? { icon: winIconImage.isEmpty() ? winIconPath : winIconImage }
      : {}),
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 16, y: 9 } }
      : { titleBarOverlay: titleBarOverlay() }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      backgroundThrottling: !testKnobs.hideWindow,
      // Stated rather than inherited: the renderer runs untrusted-by-default web content.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false
    }
  })

  if (process.platform === 'win32' && !winIconImage.isEmpty()) {
    mainWindow.setIcon(winIconImage)
  }

  mainWindow.webContents.on('preload-error', (_event, _path, error) =>
    logger.error('preload', 'Preload script error', error)
  )

  mainWindow.on('ready-to-show', () => {
    if (!testKnobs.hideWindow) mainWindow?.show()
  })

  mainWindow.on('session-end', () => {
    isQuitting = true
  })
  mainWindow.on('query-session-end', () => {
    isQuitting = true
  })

  mainWindow.on('close', (event) => {
    if (isQuitting || process.platform === 'darwin') return

    const activeCount =
      (downloadManager?.activeDownloadCount() ?? 0) + (taskManager?.activeArchiveCount() ?? 0)
    const runsForBrowser = keepsRunningForBrowser()

    if (activeCount > 0 || runsForBrowser) {
      event.preventDefault()
      mainWindow?.hide()
      ensureTray()
      if (!hasShownTrayNotification && activeCount > 0) {
        hasShownTrayNotification = true
        showNotification({
          title: 'FASTO is running in the background',
          body: 'Active downloads and archive tasks will continue. Open FASTO from the tray icon to manage or quit.'
        })
      }
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https?:/i.test(details.url)) void shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // The window only ever shows FASTO's own page. Anything else is opened in the browser,
  // never in the privileged renderer (a redirect to a remote page included).
  const staysOnAppPage = (url: string): boolean => {
    const current = mainWindow?.webContents.getURL()
    if (!current) return false
    try {
      const next = new URL(url)
      const now = new URL(current)
      return (
        next.protocol === now.protocol && next.host === now.host && next.pathname === now.pathname
      )
    } catch {
      return false
    }
  }
  const guardNavigation = (event: Electron.Event, url: string): void => {
    if (staysOnAppPage(url)) return
    event.preventDefault()
    if (/^https?:/i.test(url)) void shell.openExternal(url)
  }
  mainWindow.webContents.on('will-navigate', guardNavigation)
  mainWindow.webContents.on('will-redirect', guardNavigation)
  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault())

  // FASTO needs no web permissions: notifications, clipboard and file dialogs go through main.
  mainWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, done) =>
    done(false)
  )
  mainWindow.webContents.session.setPermissionCheckHandler(() => false)

  mainWindow.webContents.on('context-menu', (_, { isEditable, selectionText, editFlags }) => {
    const template: Electron.MenuItemConstructorOptions[] = isEditable
      ? [
          { role: 'cut', enabled: editFlags.canCut },
          { role: 'copy', enabled: editFlags.canCopy },
          { role: 'paste', enabled: editFlags.canPaste },
          { type: 'separator' },
          { role: 'selectAll', enabled: editFlags.canSelectAll }
        ]
      : selectionText.trim()
        ? [{ role: 'copy' }]
        : []
    if (template.length) Menu.buildFromTemplate(template).popup()
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.fasto.app')

  await ensureStorageLayout().catch((err) =>
    logger.warn('storage', 'Initial storage layout check failed', err)
  )

  await migrateLegacyNetworkPreferences().catch((error) => {
    logger.warn('preferences', 'Failed to migrate network-preferences.json', error)
  })
  await sealProxyPasswords().catch((error) =>
    logger.warn('preferences', 'Failed to seal proxy passwords', error)
  )

  app.setAboutPanelOptions({
    applicationName: 'FASTO',
    credits: 'FASTO — Unified Download Manager & Archive Manager'
  })

  nativeTheme.themeSource = await loadThemeSource()

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const registered = registerIpcHandlers(() => mainWindow)
  downloadManager = registered.manager
  taskManager = registered.taskManager
  networkMonitor = registered.networks

  void taskManager.init().catch((error) => {
    logger.error('tasks', 'Failed initializing task manager', error)
  })

  void startBridge({
    manager: downloadManager,
    offer: (link) => offerLink(link, ensureWindow())
  }).catch((error) => {
    logger.warn('bridge', 'Browser bridge failed to start', error)
  })

  if (app.isPackaged) app.setAsDefaultProtocolClient('fasto')

  nativeTheme.on('updated', () => {
    mainWindow?.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#0f1012' : '#f7f7f8')
    if (process.platform !== 'darwin') mainWindow?.setTitleBarOverlay(titleBarOverlay())
  })

  createWindow()
  if (testKnobs.hideWindow) app.dock?.hide()

  const settings = await loadSettings()
  logger.info('app', `FASTO started (downloadsAtOnce=${settings.downloadsAtOnce ?? 2})`)

  app.on('activate', function () {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    } else if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('before-quit', (event) => {
  isQuitting = true
  if (quitAfterSuspending || (!downloadManager && !taskManager)) return

  event.preventDefault()

  const forceQuitTimeout = setTimeout(() => {
    app.exit(0)
  }, 3000)

  void Promise.allSettled([
    downloadManager?.suspendAll(),
    taskManager?.suspendAll(),
    networkMonitor?.dispose(),
    flushLogs()
  ]).finally(() => {
    clearTimeout(forceQuitTimeout)
    quitAfterSuspending = true
    app.exit(0)
  })
})

app.on('window-all-closed', () => {
  if (process.platform === 'darwin') return
  const activeCount =
    (downloadManager?.activeDownloadCount() ?? 0) + (taskManager?.activeArchiveCount() ?? 0)
  if (!keepsRunningForBrowser() && activeCount === 0) return app.quit()
  ensureTray()
})
