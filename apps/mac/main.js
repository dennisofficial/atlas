import { join, resolve } from 'node:path'

import { app, BrowserWindow, ipcMain, View, WebContentsView } from 'electron'
import { Notification, pushNotifications, session as electronSession } from 'electron'
// electron-updater ships CommonJS and builds `autoUpdater` behind a getter, so it is read here
// rather than destructured by the ESM loader.
import electronUpdater from 'electron-updater'

import { createApnsBridge, sessionIdOfLaunchInfo, userInfoOfLaunchInfo } from './apns.js'
import {
  createDeepLinkOpener,
  deepLinkOf,
  landingUrlOf,
  launchPlanOf,
  protocolClientArgsOf,
} from './deep-links.js'
import { errorPage, startDesktopServer } from './desktop-server.js'
import { hostEnvironment, resolveBun, resolveHostScript, webRootAt } from './host-paths.js'
import { ENavigation, paneNavigationOf, sameOrigin, windowNavigationOf } from './links.js'
import { attachContextMenu, denyWindow, sendToBrowser } from './window-chrome.js'
import { createHostLauncher } from './host-launch.js'
import { swapHost } from './host-swap.js'
import { createHostTrust } from './host-trust.js'
import {
  FOCUS_WINDOW_CHANNEL,
  createClickWatcher,
  createFocusHandler,
  createSessionOpener,
  revealWindow,
} from './notification-clicks.js'
import { createPaneRegistry } from './panes.js'
import { createPageNavigation } from './page-navigation.js'
import { createBinaryUpdater, createDesktopUpdates } from './updates.js'
import {
  createElectronWebUpdater,
  manifestUrlOf,
  payloadHomeOf,
  payloadWebRoot,
  webRootFor,
} from './web-payload.js'

const FULLSCREEN_STATE = 'atlas-desktop:fullscreen'
const FULLSCREEN_QUERY = 'atlas-desktop:is-fullscreen'
const PANE_NAVIGATED = 'atlas-desktop:pane-navigated'
const PANE_TITLED = 'atlas-desktop:pane-titled'
const PANE_PARTITION = 'persist:spike'
const WINDOW_WIDTH = 1280
const WINDOW_HEIGHT = 820
const navigation = createPageNavigation({ ipcMain, log: (line) => console.error(line) })

const { autoUpdater } = electronUpdater
const desktopSecret = process.env.ATLAS_SECRET ?? crypto.randomUUID()

const hostTrust = createHostTrust({ sessionOf: () => electronSession.defaultSession })

const apns = createApnsBridge({
  secret: desktopSecret,
  notifications: Notification,
  pushes: pushNotifications,
})

ipcMain.on(FULLSCREEN_QUERY, (event) => {
  event.returnValue = BrowserWindow.fromWebContents(event.sender)?.isFullScreen() ?? false
})

ipcMain.on(
  FOCUS_WINDOW_CHANNEL,
  createFocusHandler({ app, windowOf: (contents) => BrowserWindow.fromWebContents(contents) }),
)

async function createWindow({ sessionId, path } = {}) {
  const win = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    resizable: true,
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true,
    },
  })

  hostTrust.install()

  win.on('enter-full-screen', () => win.webContents.send(FULLSCREEN_STATE, true))
  win.on('leave-full-screen', () => win.webContents.send(FULLSCREEN_STATE, false))
  win.webContents.setWindowOpenHandler(({ url }) => denyWindow(url))
  win.webContents.on('will-navigate', (event) => {
    const plan = windowNavigationOf({ url: event.url, pageUrl: win.webContents.getURL() })
    if (plan.kind === ENavigation.Stay) return
    if (deepLinkOf(event.url) !== null) {
      event.preventDefault()
      openDeepLink(event.url)
      return
    }
    sendToBrowser({ event, url: plan.url })
  })
  attachContextMenu({ win, contents: win.webContents })

  const panes = createPaneRegistry({
    create: () => {
      const view = new WebContentsView({
        webPreferences: { partition: PANE_PARTITION, contextIsolation: true },
      })
      view.webContents.setWindowOpenHandler(({ url }) => {
        if (!sameOrigin(url, view.webContents.getURL())) return denyWindow(url)
        void view.webContents.loadURL(url)
        return { action: 'deny' }
      })
      view.webContents.on('will-navigate', (event) => {
        const plan = paneNavigationOf(event.url)
        if (plan.kind === ENavigation.Browser) sendToBrowser({ event, url: plan.url })
      })
      attachContextMenu({ win, contents: view.webContents })
      const clip = new View()
      clip.addChildView(view)
      const cover = new View()
      cover.addChildView(clip)
      win.contentView.addChildView(cover)
      cover.setVisible(false)
      return { cover, clip, view }
    },
    release: ({ cover, view }) => {
      if (!win.isDestroyed()) win.contentView.removeChildView(cover)
      if (!view.webContents.isDestroyed()) view.webContents.close()
    },
    onNavigate: (report) => {
      if (!win.isDestroyed()) win.webContents.send(PANE_NAVIGATED, report)
    },
    onTitle: (report) => {
      if (!win.isDestroyed()) win.webContents.send(PANE_TITLED, report)
    },
  })

  const script = resolveHostScript({
    env: process.env,
    resourcesPath: process.resourcesPath,
    appRoot: app.getAppPath(),
  })
  const bun = resolveBun({ env: process.env, resourcesPath: process.resourcesPath })
  const home = payloadHomeOf({ userData: app.getPath('userData') })
  const bundledRoot = webRootAt({ resourcesPath: process.resourcesPath })
  const payloads = createElectronWebUpdater({
    home,
    manifestUrl: manifestUrlOf({ env: process.env }),
    appVersion: app.getVersion(),
  })
  const binary = createBinaryUpdater({ autoUpdater, enabled: app.isPackaged })

  let host
  let session

  const startSession = createHostLauncher({
    trust: (fingerprint) => hostTrust.trust(fingerprint),
    apns,
    script,
    bun,
    environmentOf: (webRoot) =>
      hostEnvironment({
        base: { ...process.env, ATLAS_SECRET: desktopSecret },
        paneOrigin: session.origin,
        updateOrigin: session.origin,
        webRoot,
        appVersion: app.getVersion(),
      }),
    log: (error) => console.error('[desktop-host] the host did not start', error),
  })

  const swapTo = async ({ hash }) => {
    try {
      const swap = await swapHost({
        current: host,
        webRoot: payloadWebRoot({ home, hash }),
        start: startSession,
        show: (page) => navigation.load({ win, url: page.url }),
      })
      host = swap.host
      if (swap.swapped) {
        payloads.updater.applied()
        console.log(`[web-payload] swapped the interface to ${hash}`)
        return true
      }
      console.error('[web-payload] the new interface did not start; keeping this one', swap.error)
    } catch (error) {
      console.error('[web-payload] the interface did not start again', error)
      if (!win.isDestroyed()) await win.loadURL(errorPage(error))
    }
    await payloads.updater.fail({ hash })
    return false
  }

  const updates = createDesktopUpdates({
    payloads: { updater: payloads.updater, check: payloads.check, swap: swapTo },
    binary,
  })

  session = await startDesktopServer({ panes, updates })

  win.on('closed', () => {
    payloads.stop()
    binary.stop()
    void host?.stop()
    session.server.close()
    panes.destroy()
  })

  try {
    const installedHash = await payloads.updater.installedRoot()
    try {
      host = startSession(webRootFor({ home, bundledRoot, installedHash }))
      await navigation.load({
        win,
        url: landingUrlOf({ pageUrl: (await host.page).url, sessionId, path }),
      })
    } catch (error) {
      if (installedHash === undefined) throw error
      console.error('[web-payload] the installed interface failed; using the bundled one', error)
      await payloads.updater.fail({ hash: installedHash })
      host = startSession(bundledRoot)
      await navigation.load({
        win,
        url: landingUrlOf({ pageUrl: (await host.page).url, sessionId, path }),
      })
    }
    payloads.start()
    binary.start()
  } catch (error) {
    await win.loadURL(errorPage(error))
  }

  return win
}

let launchSessionId

const windowNow = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]

const openDeepLink = createDeepLinkOpener({
  windowNow,
  createWindow,
  reveal: (win) => revealWindow({ app, win }),
  navigation,
  log: (line) => console.error(line),
})

const launchLinks = []
let launched = false

app.on('open-url', (event, url) => {
  event.preventDefault()
  if (launched) openDeepLink(url)
  else launchLinks.push(url)
})

const protocolClient = protocolClientArgsOf({
  defaultApp: process.defaultApp === true,
  execPath: process.execPath,
  entry: process.argv[1] === undefined ? undefined : resolve(process.argv[1]),
})
if (protocolClient !== null) app.setAsDefaultProtocolClient(...protocolClient)

app.on('ready', (_event, launchInfo) => {
  launchSessionId = sessionIdOfLaunchInfo(launchInfo)
  if (launchSessionId !== undefined) void apns.opened(userInfoOfLaunchInfo(launchInfo))
})

const openSession = createSessionOpener({ app, windowNow, createWindow, navigation })

const clicks = createClickWatcher({
  notifications: Notification,
  onClick: openSession,
  log: (line) => console.error(line),
})

app.whenReady().then(async () => {
  if (app.isPackaged) {
    void apns.start()
    void clicks.start({ pushes: pushNotifications, app })
  }
  const launch = launchPlanOf(launchLinks.splice(0))
  const created = createWindow({ sessionId: launchSessionId, path: launch.path })
  launched = true
  for (const link of launch.replay) openDeepLink(link)
  await created
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow()
  })
})

app.on('before-quit', () => electronSession.defaultSession.flushStorageData())

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
