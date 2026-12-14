import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { app, ipcMain, Menu, View, webContents } from 'electron'

import { createAppWindow, windowOf } from '../app-window.js'
import { createBrowserRuntime, PANE_COMMAND } from '../browser-runtime.js'
import { createDesktopControls } from '../desktop-controls.js'
import { createWindowLayers } from '../window-layers.js'
import { createInputDriver, createOsDriver } from './os-driver.js'
import { proveAppHistory } from './shortcut-scenario-app-history.js'
import { proveModals } from './shortcut-scenario-modals.js'
import { proveCloseHandoff } from './shortcut-scenario-close-handoff.js'
import { proveFirstClick } from './shortcut-scenario-first-click.js'
import { proveNavigation } from './shortcut-scenario-navigation.js'
import { proveNoop } from './shortcut-scenario-noop.js'
import { provePageTools } from './shortcut-scenario-tools.js'
import { proveQuit } from './shortcut-scenario-quit.js'
import { createProbe } from './shortcut-scenario-support.js'
import { proveTabs } from './shortcut-scenario-tabs.js'
import { pageHtml } from './shortcut-pages.js'

const WINDOW = { width: 1920, height: 1080 }

async function startServer() {
  const requests = []
  let release = () => undefined
  const held = new Promise((resolve) => {
    release = resolve
  })
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
    requests.push(path)
    const send = () => {
      if (response.writableEnded) return
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(pageHtml({ path }))
    }
    if (path === '/slow') {
      held.then(send)
      return
    }
    send()
  })
  await new Promise((resolve) => server.listen(0, resolve))
  const address = server.address()
  return {
    origin: `http://localhost:${address.port}`,
    requests,
    release,
    close: () => {
      server.closeAllConnections?.()
      server.close()
    },
  }
}

async function run() {
  const work = process.env.ATLAS_BROWSER_E2E_DIR
  if (work === undefined) throw new Error('ATLAS_BROWSER_E2E_DIR is required')
  const evidence = join(process.env.ATLAS_BROWSER_EVIDENCE ?? join(work, 'evidence'), 'shortcuts')
  mkdirSync(evidence, { recursive: true })
  const server = await startServer()
  const counts = { cleanup: 0 }
  const result = {
    platform: process.platform,
    origin: server.origin,
    commands: [],
    requests: server.requests,
  }
  const loads = new WeakMap()
  const tracked = new WeakSet()
  const track = (contents) => {
    if (tracked.has(contents)) return
    tracked.add(contents)
    loads.set(contents, 0)
    contents.on('did-finish-load', () => loads.set(contents, (loads.get(contents) ?? 0) + 1))
  }
  app.on('web-contents-created', (_event, contents) => track(contents))

  let win
  const reveal = (target) => {
    if (target?.isDestroyed?.() === true) return
    target?.show?.()
    target?.focus?.()
  }
  const runtime = createBrowserRuntime({ windowNow: () => win, windowOf, reveal })
  ipcMain.handle(PANE_COMMAND, (event, request) => {
    if (typeof request?.kind === 'string') {
      result.commands.push({ kind: request.kind, id: request.id ?? null })
    }
    return runtime.handleCommand(event.sender, request)
  })
  const controls = createDesktopControls({
    app,
    ipcMain,
    Menu,
    windowNow: () => win,
    windowOf,
    reveal,
    cleanup: () => {
      counts.cleanup += 1
      runtime.panes.destroy()
      server.release()
      server.close()
    },
  })
  controls.start()
  win = createAppWindow({
    width: WINDOW.width,
    height: WINDOW.height,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload.cjs'),
      contextIsolation: true,
    },
  })
  track(win.webContents)
  const layers = createWindowLayers({ win, View, onShortcut: (args) => controls.handleInput(args) })
  runtime.attachWindow(win)
  runtime.panes.attach({ win, layers })
  controls.attachWindow({ win, layers })

  let finalized = false
  const writeReport = ({ file = 'report.json' } = {}) => {
    writeFileSync(join(evidence, file), JSON.stringify(result, null, 1))
    console.log(`RESULT ${JSON.stringify(result)}`)
  }
  const released = () =>
    (result.quit?.pageIds ?? []).every((id) => {
      const held = webContents.fromId(id)
      return held === undefined || held.isDestroyed()
    })
  const finalize = () => {
    if (finalized) return
    finalized = true
    result.cleanup = counts.cleanup
    result.quit = {
      ...result.quit,
      cleanup: counts.cleanup,
      panes: runtime.panes.size(),
      pagesReleased: released(),
      windowDestroyed: win?.isDestroyed?.() === true,
    }
    writeReport()
  }
  let stopping = false
  app.on('will-quit', (event) => {
    if (stopping) return
    event.preventDefault()
    const started = Date.now()
    const settle = () => {
      if (!released() && Date.now() - started < 2000) {
        setTimeout(settle, 50)
        return
      }
      stopping = true
      finalize()
      app.quit()
    }
    setTimeout(settle, 50)
  })

  const nativeOf = () => ({
    focus: layers.focusedPaneId?.(),
    overlay: layers.hasOverlay?.() === true,
    windowFocused: win.isFocused?.() === true,
  })

  try {
    await win.loadURL(
      `${pathToFileURL(join(work, 'shortcut-host.html')).href}?origin=${encodeURIComponent(server.origin)}`,
    )
    app.focus({ steal: true })
    win.focus()
    const probe = createProbe({ win, origin: server.origin, webContents })
    const os = createOsDriver({ platform: process.platform, evidence })
    const input = createInputDriver({
      platform: process.platform,
      box: () => win.getContentBounds(),
      keyboardTool: process.env.ATLAS_MAC_KEYBOARD,
    })
    result.contentBounds = win.getContentBounds()
    result.inputSettles = input.settles()
    if (process.env.ATLAS_SHORTCUT_SCENARIO === 'app-history') {
      result.appHistory = await proveAppHistory({
        probe,
        input,
        origin: server.origin,
        win,
      })
      writeReport({ file: 'app-history-report.json' })
      app.exit(0)
      return
    }
    if (process.env.ATLAS_SHORTCUT_SCENARIO === 'first-click') {
      result.firstClick = await proveFirstClick({
        probe,
        input,
        origin: server.origin,
        win,
        native: nativeOf,
        os,
        activateWindow: () => {
          app.focus({ steal: true })
          win.focus()
        },
      })
      writeReport({ file: 'first-click-report.json' })
      app.exit(0)
      return
    }
    if (process.env.ATLAS_SHORTCUT_SCENARIO === 'close-handoff') {
      result.closeHandoff = await proveCloseHandoff({
        probe,
        input,
        origin: server.origin,
        win,
        native: nativeOf,
      })
      writeReport({ file: 'close-handoff-report.json' })
      app.exit(0)
      return
    }
    result.navigation = await proveNavigation({
      probe,
      input,
      origin: server.origin,
      loads,
      hostLoads: () => loads.get(win.webContents) ?? 0,
      win,
      native: nativeOf,
      activateWindow: () => {
        app.focus({ steal: true })
        win.focus()
      },
    })
    result.pages = probe.pages().map((contents) => ({ id: contents.id, url: contents.getURL() }))
    result.tabs = await proveTabs({ probe, input, origin: server.origin, win })
    result.saves = await win.webContents.executeJavaScript(
      'window.sessionBrowserFixture?.saved?.() ?? 0',
    )
    result.tools = await provePageTools({
      probe,
      input,
      origin: server.origin,
      win,
      commands: result.commands,
      native: nativeOf,
    })
    result.closeHandoff = await proveCloseHandoff({
      probe,
      input,
      origin: server.origin,
      win,
      native: nativeOf,
    })
    result.noop = await proveNoop({ probe, input, win, commands: result.commands })
    result.modals = await proveModals({ probe, input, win })
    await proveQuit({
      probe,
      input,
      os,
      box: () => win.getContentBounds(),
      win,
      result,
      cleanup: () => counts.cleanup,
      commands: result.commands,
    })
  } catch (error) {
    result.error = String(error?.stack ?? error)
    writeReport()
    app.exit(1)
  }
}

app.whenReady().then(() =>
  run().catch((error) => {
    const text = String(error?.stack ?? error)
    console.log(`RESULT ${JSON.stringify({ error: text })}`)
    console.error(text)
    app.exit(1)
  }),
)
