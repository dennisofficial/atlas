import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { app, ipcMain, View, WebContentsView } from 'electron'

import { createAppWindow } from '../app-window.js'
import { PANE_COMMAND, paneWebPreferences } from '../browser-runtime.js'
import { placePane, showPane } from '../pane-view.js'
import { createWindowLayers } from '../window-layers.js'
import { createInputDriver, createOsDriver, sleep } from './os-driver.js'
import { proveBrowserSheet } from './composition-sheet.js'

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

const BROWSER_PAGE = `data:text/html,${encodeURIComponent(
  `<html><body style="margin:0;background:rgb(0,0,0)">
<div id="spacer" style="height:1600px"></div>
<div id="live" style="position:fixed;right:0;top:0;left:0;bottom:0;background:rgb(0,200,0)"></div>
<input id="field" style="position:fixed;left:40px;top:40px;width:240px;height:36px;font:14px sans-serif">
<script>
window.clicks = 0
window.ticks = 0
document.addEventListener('mousedown', () => { window.clicks += 1 })
const live = document.getElementById('live')
setInterval(() => {
  window.ticks += 1
  const g = Math.round(190 + (56 * (Date.now() % 800)) / 800)
  live.style.background = 'rgb(0,' + g + ',0)'
}, 40)
</script>
</body></html>`,
)}`

const HOST_STATE = `({
  open: document.querySelector('[data-slot="dialog-content"]') !== null,
  field: document.getElementById('host-field')?.value ?? null,
  active: document.activeElement?.id ?? null,
  backdrop: window.hostBackdropClicks ?? 0,
  header: window.hostHeaderClicks ?? 0,
  card: window.hostCardClicks ?? 0,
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
  let appliedOverlay
  let overlayCommands = 0
  ipcMain.handle(PANE_COMMAND, (_event, request) => {
    if (request?.kind !== 'overlay') return true
    layers.setOverlay(request.open === true)
    overlayCommands += 1
    appliedOverlay?.(request.open === true)
    return true
  })
  ipcMain.on(FULLSCREEN_QUERY, (event) => {
    event.returnValue = false
  })

  await win.loadURL(pathToFileURL(join(dir, 'host.html')).href)

  const browser = new WebContentsView({ webPreferences: paneWebPreferences() })
  const clip = new View()
  clip.addChildView(browser)
  const cover = new View()
  cover.addChildView(clip)
  const pane = { cover, clip, view: browser }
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
  const input = createInputDriver({ platform: process.platform, box })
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
  const closedA = await os.shot({ box: box(), name: '01-browser-visible' })
  await sleep(320)
  const closedB = await os.shot({ box: box() })
  result.closed = {
    host: await hostState(),
    browser: closedA.green(P.browser),
    header: closedA.green(P.header),
    chrome: closedA.green(P.chrome),
    animation: Math.abs(closedB.green(P.browser) - closedA.green(P.browser)),
    focusedBefore: browser.webContents.isFocused(),
  }

  await input.click(P.browser)
  await input.press('Down')
  const scrolled = await browserState()
  await input.click(P.browserField)
  await input.type('abc')
  result.browserInput = { ...scrolled, ...(await browserState()) }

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

  const openA = await os.shot({ box: box(), name: '02-overlay-open' })
  await sleep(200)
  const openB = await os.shot({ box: box() })
  await sleep(220)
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
  result.hostTyping = await hostState()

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
    win,
    layers,
    os,
    input,
    box,
    browserState,
    changeModal,
    points: P,
  })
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
