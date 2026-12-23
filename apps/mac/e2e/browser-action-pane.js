import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ipcMain, View } from 'electron'

import { createAppWindow, windowOf } from '../app-window.js'
import { createBrowserDownloads } from '../browser-downloads.js'
import { createBrowserRuntime } from '../browser-runtime.js'
import { createWindowLayers } from '../window-layers.js'

const sessionId = 'fixture'
const tabId = 'one'
const id = `pane:${sessionId}:${tabId}`

export async function openBrowserFixture(url) {
  const win = createAppWindow({
    width: 1100,
    height: 800,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload.cjs'),
      contextIsolation: true,
    },
  })
  const runtime = createBrowserRuntime({ windowNow: () => win, windowOf, reveal: () => win.show() })
  runtime.bind(ipcMain)
  const layers = createWindowLayers({ win, View, onShortcut: runtime.onShortcut })
  runtime.attachWindow(win)
  runtime.panes.attach({ win, layers })
  await win.loadURL('data:text/html,<title>Trusted host</title>')
  const host = (script) => win.webContents.executeJavaScript(script)
  const command = {
    kind: 'show',
    id,
    url,
    rect: { x: 50, y: 50, width: 1000, height: 700 },
    radius: 12,
  }
  await host(
    `window.activity = []; window.atlasDesktop.onBrowserActivity(event => window.activity.push(event.kind)); window.atlasDesktop.sendPaneCommand(${JSON.stringify(command)})`,
  )
  const { webContents } = runtime.panes.targetOf({ sessionId, tabId }).entry.pane.view
  if (webContents.isLoading()) await once(webContents, 'did-finish-load')
  webContents.session.on('will-download', (_event, item) => {
    item.setSavePath(join(tmpdir(), `atlas-e2e-${item.getFilename()}`))
  })
  createBrowserDownloads({ session: webContents.session })
  const execute = (input, extra = {}) =>
    runtime.execute({
      callId: crypto.randomUUID(),
      sessionId,
      input: { tabId, ...input },
      ...extra,
    })
  const control = (human) =>
    host(`window.atlasDesktop.browserControl(${JSON.stringify({ id, human })})`)
  const checkControl = async () => {
    const escape = await execute({ action: 'press', key: 'Escape' })
    const afterEscape = await control()
    const taken = await control(true)
    const blocked = await execute({ action: 'click', x: 100, y: 100 })
    const released = await control(false)
    const resumed = await execute({ action: 'hover', x: 10, y: 10 })
    return {
      escape: escape.ok,
      afterEscape,
      taken,
      blocked: blocked.ok,
      released,
      resumed: resumed.ok,
      events: await host('window.activity'),
    }
  }
  const openBackground = async (url) => {
    const opened = runtime.panes.openBackground({ sessionId, url })
    await opened.warm
    const { webContents: contents } = runtime.panes.targetOf({ sessionId, tabId: opened.tabId })
      .entry.pane.view
    if (contents.isLoading()) await once(contents, 'did-finish-load')
    return { ...opened, webContents: contents }
  }
  return {
    win,
    layers,
    webContents,
    execute,
    checkControl,
    openBackground,
    hide: () => runtime.panes.apply({ kind: 'hide', id }),
    show: () =>
      runtime.panes.apply({
        kind: 'show',
        id,
        url,
        rect: { x: 50, y: 50, width: 1000, height: 700 },
        radius: 12,
      }),
    close: () => {
      runtime.panes.destroy()
      layers.destroy()
      win.close()
    },
  }
}
