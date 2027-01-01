import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, dialog, ipcMain, session, View } from 'electron'

import { createAppWindow, windowOf } from '../app-window.js'
import { createBrowserRuntime } from '../browser-runtime.js'
import { browserProfileHooks, setupBrowserProfiles } from '../browser-storage.js'
import { createWindowLayers } from '../window-layers.js'
import { sleep } from './browser-action-support.js'
import { startSignInServer } from './sign-in-server.js'

app.commandLine.appendSwitch('host-resolver-rules', 'MAP *.test 127.0.0.1')
app.commandLine.appendSwitch('ignore-certificate-errors')
app.setPath('userData', mkdtempSync(join(tmpdir(), 'atlas-sign-in-e2e-')))
app.on('window-all-closed', () => undefined)

const sessionId = 'fixture'
const COPY = { action: 'copySignIns', sites: ['shop.test'], path: 'signins.json' }
const APPLY = { action: 'applySignIns', path: 'signins.json' }

const titleSoon = async (webContents, title) => {
  for (let attempt = 0; attempt < 100 && webContents.getTitle() !== title; attempt += 1) {
    await sleep(50)
  }
  return webContents.getTitle()
}

const scenario = async () => {
  const fixture = await startSignInServer()
  const win = createAppWindow({ width: 1100, height: 800, webPreferences: {} })
  win.show()
  let profiles
  let reply = 1
  const asked = []
  const consent = {
    showMessageBox: (parent, options) => {
      if (reply === 'native') return dialog.showMessageBox(parent, options)
      const { signal: _signal, ...shown } = options
      asked.push({ parented: parent === win, ...shown })
      return Promise.resolve({ response: reply })
    },
  }
  const hooks = browserProfileHooks(() => profiles)
  const runtime = createBrowserRuntime({
    ...hooks,
    signInHost: { ...hooks.signInHost, dialog: consent, consentTimeoutMs: 2000 },
    windowNow: () => win,
    windowOf,
    reveal: () => win.show(),
  })
  profiles = setupBrowserProfiles({ app, dialog, ipcMain, windowNow: () => win, windowOf })
  const layers = createWindowLayers({ win, View, onShortcut: runtime.onShortcut })
  runtime.attachWindow(win)
  runtime.panes.attach({ win, layers })

  const execute = (input, signIns) =>
    runtime.execute({
      callId: crypto.randomUUID(),
      sessionId,
      input,
      ...(signIns === undefined ? {} : { signIns }),
    })

  const open = async (url) => {
    const { tabId, warm } = runtime.panes.openBackground({ sessionId, url })
    await warm
    const { webContents } = runtime.panes.targetOf({ sessionId, tabId }).entry.pane.view
    if (webContents.isLoading()) await once(webContents, 'did-finish-load')
    return webContents
  }

  const shop = await open(fixture.urlOf('shop.test', '/login'))
  const other = await open(fixture.urlOf('other.test', '/login'))
  const partner = await open(fixture.urlOf('partner.test', '/?frame=/embed'))
  const visit = (path) => shop.loadURL(fixture.urlOf('shop.test', path))
  const signedInTitle = async () => {
    await visit('/')
    return shop.getTitle()
  }
  const chipSeen = async () => {
    await partner.loadURL(fixture.urlOf('partner.test', '/?frame=/embed-check'))
    return fixture.lastSeen('shop.test', '/embed-check').chip === fixture.token
  }
  const otherKept = async () => {
    await other.loadURL(fixture.urlOf('other.test', '/'))
    return fixture.lastSeen('other.test', '/').other === fixture.token
  }
  const copied = async () => (await execute(COPY)).signIns

  const report = { token: fixture.token, before: await signedInTitle() }
  report.copy = await execute(COPY)
  const { signIns } = report.copy
  if (signIns === undefined) throw new Error(`The copy failed: ${report.copy.message}`)

  await visit('/logout')
  await partner.loadURL(fixture.urlOf('partner.test', '/?frame=/embed-logout'))
  await visit('/stale')
  report.signedOut = await signedInTitle()
  report.chipAfterSignOut = await chipSeen()

  report.apply = await execute(APPLY, signIns)
  report.reloadedTitle = await titleSoon(shop, 'Signed in')
  report.signedInAgain = await signedInTitle()
  report.chipAfterApply = await chipSeen()
  report.otherKept = await otherKept()
  report.restored = await copied()

  const rejected = { ...signIns.cookies[0], name: 'big', value: 'x'.repeat(5000) }
  const dropped = { ...signIns.cookies[0], name: 'lax', sameSite: 'None', secure: false }
  delete dropped.partitionKey
  dropped.sourceScheme = 'NonSecure'
  report.rejected = await execute(APPLY, { ...signIns, cookies: [rejected] })
  report.afterRejected = await copied()
  report.dropped = await execute(APPLY, { ...signIns, cookies: [dropped] })
  report.afterDropped = await copied()

  runtime.panes.apply({ kind: 'closeSession', sessionId })
  report.emptied = await execute(APPLY, { ...signIns, cookies: [] })
  report.afterEmptied = await copied()
  report.appliedWithoutTab = await execute(APPLY, signIns)
  report.copiedWithoutTab = await copied()
  report.tabs = runtime.panes.size()
  const others = await session.fromPartition('persist:spike').cookies.get({ name: 'other' })
  report.otherWithoutTab = others[0]?.value

  reply = 0
  report.refusedCopy = await execute(COPY)
  report.refusedApply = await execute(APPLY, { ...signIns, cookies: [] })
  reply = 1
  report.afterRefused = await copied()

  const askedBeforeHidden = asked.length
  win.hide()
  report.hidden = await execute(COPY)
  report.askedWhileHidden = asked.length - askedBeforeHidden
  win.show()

  report.asked = asked.slice(0, 2)
  reply = 'native'
  report.unanswered = await execute(COPY)
  fixture.close()
  return report
}

const run = async () => {
  let report
  try {
    await app.whenReady()
    report = await scenario()
  } catch (error) {
    report = { error: error.stack ?? String(error) }
  }
  process.stdout.write(`RESULT ${JSON.stringify(report)}\n`, () => app.exit(0))
}

void run()
