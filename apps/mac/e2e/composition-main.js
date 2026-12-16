import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { app, ipcMain, View } from 'electron'

import { createAppWindow } from '../app-window.js'
import { BROWSER_PROFILE_PARTITION, PANE_COMMAND, paneWebPreferences } from '../browser-runtime.js'
import { createPaneView } from '../pane-create.js'
import { placePane, showPane } from '../pane-view.js'
import { createWindowLayers } from '../window-layers.js'
import { createInputDriver, createOsDriver, sleep } from './os-driver.js'
import { proveBrowserSheet } from './composition-sheet.js'
import { proveBrowserOverlays } from './composition-overlays.js'
import { BROWSER_PAGE, setBrowserBand } from './composition-browser.js'

const SLOT_ID = 'pane:e2e:1'
const SLOT = { x: 560, y: 120, width: 700, height: 480 }
const RADIUS = 12
const WINDOW = { width: 1920, height: 1080 }
const FULLSCREEN_QUERY = 'atlas-desktop:is-fullscreen'

const P = {
  browser: { x: 900, y: 200 },
  header: { x: 900, y: 30 },
  chrome: { x: 200, y: 300 },
  overCard: { x: 620, y: 380 },
  backdrop: { x: 900, y: 520 },
  headerClick: { x: 1300, y: 30 },
  browserField: { x: 720, y: 178 },
  hostButton: { x: 100, y: 32 },
  hostField: { x: 400, y: 300 },
}

const HOST_STATE = `({
  open: document.querySelector('[data-slot="dialog-content"]') !== null,
  field: document.getElementById('host-field')?.value ?? null,
  active: document.activeElement?.id ?? null,
  backdrop: window.hostBackdropClicks ?? 0,
  header: window.hostHeaderClicks ?? 0,
  card: window.hostCardClicks ?? 0,
  inputValues: window.hostInputValues ?? [],
  fieldKeys: window.hostFieldKeys ?? [],
  clip: Array.from(document.querySelectorAll('[data-app-root] > *')).map((node) => node.style.clipPath),
  slot: (() => {
    const el = document.querySelector('[data-native-browser-slot]')
    if (el === null) return null
    const r = el.getBoundingClientRect()
    return { x: r.left, y: r.top, width: r.width, height: r.height }
  })(),
})`

const BROWSER_STATE = `({
  clicks: window.clicks ?? 0,
  ticks: window.ticks ?? 0,
  field: document.getElementById('field')?.value ?? null,
  active: document.activeElement?.id ?? null,
  scrollY: Math.round(window.scrollY),
  timeOrigin: performance.timeOrigin,
})`

const spread = (values) => Math.max(...values) - Math.min(...values)
const collectKeys = (contents) => {
  const keys = []
  contents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' || input.type === 'rawKeyDown') keys.push(input.key)
  })
  return keys
}

async function run() {
  const dir = process.env.ATLAS_BROWSER_E2E_DIR
  if (dir === undefined) throw new Error('ATLAS_BROWSER_E2E_DIR is required')
  const win = createAppWindow({
    width: WINDOW.width,
    height: WINDOW.height,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload.cjs'),
      contextIsolation: true,
    },
  })
  const layers = createWindowLayers({ win, View })
  const hostKeys = collectKeys(win.webContents)
  let appliedOverlay
  let overlayCommands = 0
  ipcMain.handle(PANE_COMMAND, (_event, request) => {
    if (request?.kind !== 'overlay') return true
    layers.setOverlay(request.open === true, request.regions)
    overlayCommands += 1
    appliedOverlay?.(request.open === true)
    return true
  })
  ipcMain.on(FULLSCREEN_QUERY, (event) => {
    event.returnValue = false
  })

  await win.loadURL(pathToFileURL(join(dir, 'host.html')).href)

  const pane = createPaneView({
    win: () => win,
    partition: BROWSER_PROFILE_PARTITION,
    webPreferences: paneWebPreferences(),
  })
  const { cover, view: browser } = pane
  const browserKeys = collectKeys(browser.webContents)
  placePane({ pane, rect: SLOT, radius: RADIUS })
  showPane({ pane, visible: true })
  layers.addCover({ id: SLOT_ID, view: cover, contents: browser.webContents })

  let loads = 0
  browser.webContents.on('did-finish-load', () => {
    loads += 1
  })
  await browser.webContents.loadURL(BROWSER_PAGE)
  const box = () => win.getContentBounds()
  const os = createOsDriver({
    platform: process.platform,
    evidence: process.env.ATLAS_BROWSER_EVIDENCE,
  })
  const input = createInputDriver({
    platform: process.platform,
    box,
    keyboardTool: process.env.ATLAS_MAC_KEYBOARD,
  })
  const hostState = () => win.webContents.executeJavaScript(HOST_STATE)
  const browserState = () => browser.webContents.executeJavaScript(BROWSER_STATE)
  const browserId = browser.webContents.id
  const result = { platform: process.platform, contentBounds: box(), paneRect: SLOT }
  const openModal = async () => {
    let state = await hostState()
    for (let attempt = 0; attempt < 3 && state.open !== true; attempt += 1) {
      await input.click(P.hostButton)
      await sleep(700)
      state = await hostState()
    }
    return state
  }
  await sleep(900)
  result.contentBounds = box()
  await setBrowserBand({ browser: browser.webContents, band: 190 })
  const closedA = await os.shot({ box: box(), name: '01-browser-visible' })
  await setBrowserBand({ browser: browser.webContents, band: 230 })
  const closedB = await os.shot({ box: box() })
  result.closed = {
    host: await hostState(),
    browser: closedA.green(P.browser),
    header: closedA.green(P.header),
    chrome: closedA.green(P.chrome),
    animation: Math.abs(closedB.green(P.browser) - closedA.green(P.browser)),
    focusedBefore: browser.webContents.isFocused(),
  }

  app.focus({ steal: true })
  win.focus()
  browser.webContents.focus()
  for (let waited = 0; waited < 5000 && !browser.webContents.isFocused(); waited += 100)
    await sleep(100)
  if (!browser.webContents.isFocused()) throw new Error('browser webContents never took focus')
  await input.click(P.browser)
  await input.press('Down')
  const atScroll = { ...(await browserState()), focused: browser.webContents.isFocused() }
  const nativeKeys = [...browserKeys]
  await input.click(P.browserField)
  await input.type('abc')
  result.browserInput = { ...atScroll, ...(await browserState()), atScroll, nativeKeys }
  await win.webContents.executeJavaScript('window.fixtureOpenModal()')
  await sleep(700)
  result.focusReturn = {
    opened: { host: await hostState(), overlay: layers.hasOverlay() },
  }
  await input.press('Escape')
  await sleep(800)
  result.focusReturn.escaped = {
    host: await hostState(),
    overlay: layers.hasOverlay(),
    browserFocused: browser.webContents.isFocused(),
    pageFocused: await browser.webContents.executeJavaScript('document.hasFocus()'),
  }
  await input.type('z')
  result.focusReturn.typed = await browserState()

  await input.click(P.hostButton)
  await sleep(700)
  result.opened = { host: await hostState(), overlay: layers.hasOverlay() }

  await setBrowserBand({ browser: browser.webContents, band: 190 })
  const openA = await os.shot({ box: box(), name: '02-overlay-open' })
  await setBrowserBand({ browser: browser.webContents, band: 230 })
  const openB = await os.shot({ box: box() })
  await setBrowserBand({ browser: browser.webContents, band: 200 })
  const openC = await os.shot({ box: box() })
  result.open = {
    browser: openA.green(P.browser),
    overCard: openA.green(P.overCard),
    header: openA.green(P.header),
    chrome: openA.green(P.chrome),
    animation: spread(
      [P.browser].flatMap((point) => [openA, openB, openC].map((f) => f.green(point))),
    ),
  }

  await input.click(P.hostField)
  await input.type('hello')
  result.hostTyping = { ...(await hostState()), nativeKeys: [...hostKeys] }

  await input.click(P.headerClick)
  result.headerClick = await hostState()

  result.reopenedForBackdrop = await openModal()
  await input.click(P.backdrop)
  result.backdropClick = { host: await hostState(), browser: await browserState() }

  result.reopenedForEscape = await openModal()

  await input.press('Escape')
  await sleep(700)
  result.escape = {
    host: await hostState(),
    overlay: layers.hasOverlay(),
    browserFocused: browser.webContents.isFocused(),
    pageFocused: await browser.webContents.executeJavaScript('document.hasFocus()'),
    browser: await browserState(),
    loads,
    id: browserId,
  }

  await input.click(P.browser)
  await sleep(250)
  result.closedAgain = {
    host: await hostState(),
    browser: await browserState(),
    frame: (await os.shot({ box: box(), name: '03-overlay-closed' })).green(P.browser),
  }

  const ids = new Set()
  const origins = new Set()
  const changeModal = async (open) => {
    const applied = new Promise((resolve) => {
      appliedOverlay = (next) => {
        if (next !== open) return
        appliedOverlay = undefined
        resolve()
      }
    })
    await win.webContents.executeJavaScript(`window.fixtureSetModal(${open})`)
    await applied
  }
  const beforeFlips = overlayCommands
  for (let flip = 0; flip < 50; flip += 1) {
    await changeModal(flip % 2 === 0)
    ids.add(browser.webContents.id)
    origins.add(await browser.webContents.executeJavaScript('performance.timeOrigin'))
  }
  await sleep(400)
  result.flips = {
    overlayCommands: overlayCommands - beforeFlips,
    ids: [...ids],
    origins: [...origins],
    live: !browser.webContents.isDestroyed(),
    ticks: (await browserState()).ticks,
    frame: (await os.shot({ box: box(), name: '04-after-flips' })).green(P.browser),
  }

  result.sheet = await proveBrowserSheet({
    browser: browser.webContents,
    win,
    layers,
    os,
    input,
    box,
    browserState,
    changeModal,
    points: P,
  })
  if (process.platform === 'darwin') {
    const context = { win, layers, os, input, box, browserState, browser: browser.webContents }
    result.overlays = await proveBrowserOverlays(context)
  }
  const coverBefore = cover.getBounds()
  win.setContentSize(1200, 800)
  await sleep(500)
  result.resize = {
    cover: cover.getBounds(),
    coverBefore,
    host: win.contentView.children[0].getBounds(),
    content: box(),
    frame: (await os.shot({ box: box(), name: '05-resized' })).green(P.browser),
  }

  console.log(`RESULT ${JSON.stringify(result)}`)
  layers.destroy()
  win.destroy()
  app.exit(0)
}

app.whenReady().then(() =>
  run().catch((error) => {
    console.log(`RESULT ${JSON.stringify({ error: String(error?.stack ?? error) })}`)
    app.exit(1)
  }),
)
