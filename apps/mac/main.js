import { join, resolve } from 'node:path'

import { app, BaseWindow, dialog, ipcMain, Menu, powerMonitor, View } from 'electron'
import { Notification, pushNotifications, session as electronSession } from 'electron'
// electron-updater ships CommonJS and builds `autoUpdater` behind a getter, so it is read here
// rather than destructured by the ESM loader.
import electronUpdater from 'electron-updater'

import { createAppWindow, windowOf } from './app-window.js'
import { createApnsBridge, sessionIdOfLaunchInfo, userInfoOfLaunchInfo } from './apns.js'
import { BROWSER_PROFILE_PARTITION, createBrowserRuntime } from './browser-runtime.js'
import {
  createDeepLinkOpener,
  deepLinkOf,
  landingUrlOf,
  launchPlanOf,
  protocolClientArgsOf,
} from './deep-links.js'
import { errorPage, startDesktopServer } from './desktop-server.js'
import { hostEnvironment, resolveBun, resolveHostScript, webRootAt } from './host-paths.js'
import { ENavigation, windowNavigationOf } from './links.js'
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
import { applyPanePermissions } from './pane-permissions.js'
import { createWindowLayers } from './window-layers.js'
import { createPageNavigation } from './page-navigation.js'
import { createBinaryUpdater, createDesktopUpdates } from './updates.js'
import { createDesktopControls } from './desktop-controls.js'
import { requestBrowserPermission } from './request-browser-permission.js'
import {
  createElectronWebUpdater,
  manifestUrlOf,
  payloadHomeOf,
  payloadWebRoot,
  webRootFor,
} from './web-payload.js'

const FULLSCREEN_STATE = 'atlas-desktop:fullscreen'
const FULLSCREEN_QUERY = 'atlas-desktop:is-fullscreen'
const WINDOW_WIDTH = 1280
const WINDOW_HEIGHT = 820
const navigation = createPageNavigation({ ipcMain, log: (line) => console.error(line) })

const { autoUpdater } = electronUpdater
const desktopSecret = process.env.ATLAS_SECRET ?? crypto.randomUUID()

const hostTrust = createHostTrust({ sessionOf: () => electronSession.defaultSession })

const browser = createBrowserRuntime({
  windowNow: () => windowNow(),
  windowOf: (contents) => windowOf(contents),
  reveal: (win) => revealWindow({ app, win }),
  shortcut: (args) => controls.handleInput(args),
})
browser.bind(ipcMain)

const apns = createApnsBridge({
  secret: desktopSecret,
  notifications: Notification,
  pushes: pushNotifications,
})

ipcMain.on(FULLSCREEN_QUERY, (event) => {
  event.returnValue = windowOf(event.sender)?.isFullScreen() ?? false
})

ipcMain.on(
  FOCUS_WINDOW_CHANNEL,
  createFocusHandler({ app, windowOf: (contents) => windowOf(contents) ?? null }),
)

async function createWindow({ sessionId, path } = {}) {
  const win = createAppWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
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

  const layers = createWindowLayers({ win, View, onShortcut: browser.onShortcut })
  browser.attachWindow(win)
  browser.panes.attach({ win, layers })
  controls.attachWindow({ win, layers })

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
  const binary = createBinaryUpdater({
    autoUpdater,
    enabled: app.isPackaged,
    beforeRestart: () => controls.allowQuit(),
  })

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

  const desktop = { panes: browser.panes, updates, secret: desktopSecret, browser }
  session = await startDesktopServer(desktop)

  win.on('closed', () => {
    payloads.stop()
    binary.stop()
    void host?.stop()
    session.server.close()
    browser.detachWindow(win)
    browser.panes.detach(win)
    controls.detachWindow(win)
    layers.destroy()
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

const windowNow = () => BaseWindow.getFocusedWindow() ?? BaseWindow.getAllWindows()[0]
const controls = createDesktopControls({
  app,
  ipcMain,
  Menu,
  windowNow,
  windowOf,
  reveal: (win) => revealWindow({ app, win }),
  cleanup: () => {
    electronSession.defaultSession.flushStorageData()
    browser.panes.destroy()
  },
  signals: process,
})
powerMonitor.on('shutdown', () => controls.allowQuit())
const requestPanePermission = ({ origin, permission }) =>
  requestBrowserPermission({ dialog, win: windowNow(), origin, permission })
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
  controls.start()
  applyPanePermissions({
    session: electronSession.fromPartition(BROWSER_PROFILE_PARTITION),
    requestPermission: requestPanePermission,
  })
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
    const existing = windowNow()
    if (existing === undefined) void createWindow()
    else revealWindow({ app, win: existing })
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
