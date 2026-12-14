import assert from 'node:assert/strict'

import { sleep } from './os-driver.js'

export { assert }

const HOST_STATE = `({
  ready: typeof window.__shortcutState === 'object' && window.__shortcutState !== null,
  model: window.__shortcutState ?? null,
  received: window.__shortcutReceived ?? null,
  dialog: document.querySelector('[data-slot="dialog-content"]') !== null,
  sheet: document.querySelector('[data-slot="sheet-content"]') !== null,
  sheetSlot:
    document.querySelector(
      '[data-slot="sheet-content"] [data-native-browser-slot]',
    ) !== null,
  quit: document.querySelector('[data-slot="alert-dialog-content"]') !== null,
  quitTitle: document.querySelector('[data-slot="alert-dialog-title"]')?.textContent ?? null,
  quitButtons: Array.from(
    document.querySelectorAll('[data-slot="alert-dialog-footer"] button'),
  ).map((button) => button.textContent?.trim() ?? ''),
  quitCount: document.querySelectorAll('[data-slot="alert-dialog-content"]').length,
  noTabs: (document.body.innerText ?? '').includes('No tabs open'),
  findOpen: document.querySelector('input[aria-label="Find in page"]') !== null,
  findStatus:
    document.querySelector('[data-shortcut-browser] span[aria-live="polite"]')?.textContent ?? null,
  address: document.querySelector('input[aria-label="Address"]')?.value ?? null,
  active: (() => {
    const element = document.activeElement
    if (element === null) return null
    const label = element.getAttribute('aria-label')
    if (label !== null && label !== '') return label
    if (element.id !== '') return element.id
    return element.tagName ?? null
  })(),
  activeText: (document.activeElement?.textContent ?? '').trim(),
  activeInsideBrowser: (() => {
    const root = document.querySelector('[data-shortcut-browser]')
    return root !== null && document.activeElement !== null && root.contains(document.activeElement)
  })(),
  selection: (() => {
    const element = document.activeElement
    if (!(element instanceof HTMLInputElement)) return null
    return { start: element.selectionStart, end: element.selectionEnd, length: element.value.length }
  })(),
  slot: (() => {
    const element = document.querySelector('[data-native-browser-slot]')
    if (element === null) return null
    const rect = element.getBoundingClientRect()
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
  })(),
})`

const PAGE_STATE = `({
  href: location.href,
  path: location.pathname,
  field: document.getElementById('field')?.value ?? null,
  ticks: window.ticks ?? 0,
  clicks: window.clicks ?? 0,
  escapes: window.escapes ?? 0,
  keys: Array.isArray(window.keys) ? window.keys : [],
  lastClickModifiers: window.lastClickModifiers ?? null,
  active: (() => {
    const id = document.activeElement?.id ?? ''
    return id === '' ? null : id
  })(),
  focused: document.hasFocus(),
})`

const POINTER_SPY = `(() => {
  if (window.__osPointer === undefined) {
    window.addEventListener('mousemove', (event) => {
      window.__osPointer = { x: event.clientX, y: event.clientY }
    }, true)
  }
  window.__osPointer = null
  return true
})()`

const POINTER_SEEN = 'window.__osPointer ?? null'

export const clickVisible = async ({ input, rect, bounds, label }) => {
  assert(rect !== null && rect !== undefined, `missing visible control ${label}`)
  assert(rect.width > 0 && rect.height > 0, `hidden control ${label}`)
  const inside =
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.width <= bounds.width &&
    rect.y + rect.height <= bounds.height
  assert(
    inside,
    `control ${label} at ${JSON.stringify(rect)} is outside content bounds ${JSON.stringify(bounds)}`,
  )
  await input.click({ x: rect.cx, y: rect.cy })
}

export const activePaneIdOf = (state) =>
  state.model?.activeId === undefined || state.model?.activeId === null
    ? undefined
    : `pane:e2e:${state.model.activeId}`

export const activePaneOf = (state) => {
  const id = activePaneIdOf(state)
  return id === undefined ? undefined : state.model?.panes?.find((pane) => pane.id === id)
}

export const tabUrlOf = ({ state, id }) =>
  state.model?.tabs?.find((tab) => tab.id === id)?.url ?? null

export const activeUrlOf = (state) => tabUrlOf({ state, id: state.model?.activeId })

export const pathOfUrl = (url) => {
  try {
    return new URL(url).pathname
  } catch {
    return ''
  }
}

const rectScript = (selector) => `(() => {
  const element = document.querySelector(${JSON.stringify(selector)})
  if (element === null) return null
  const rect = element.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height,
    cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 }
})()`

export function createProbe({ win, origin, webContents }) {
  const host = () => win.webContents.executeJavaScript(HOST_STATE)
  const waitFor = async ({ read, message, timeout = 15_000 }) => {
    const started = Date.now()
    while (Date.now() - started < timeout) {
      const value = await read()
      if (value !== undefined && value !== null && value !== false) return value
      await sleep(100)
    }
    let last
    try {
      last = await read()
    } catch {}
    throw new Error(`timed out: ${message}\nlast: ${JSON.stringify(last)}`)
  }
  const rectIn = async ({ contents, selector }) => contents.executeJavaScript(rectScript(selector))
  const rectOf = (selector) => rectIn({ contents: win.webContents, selector })
  const rectOfText = ({ selector, text }) =>
    win.webContents.executeJavaScript(`(() => {
    const elements = Array.from(document.querySelectorAll(${JSON.stringify(selector)}))
    const element = elements.find((candidate) => (candidate.textContent ?? '').trim() === ${JSON.stringify(text)})
    if (element === undefined) return null
    const rect = element.getBoundingClientRect()
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height,
      cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 }
  })()`)
  const pages = () =>
    webContents.getAllWebContents().filter((contents) => {
      if (contents.isDestroyed() || contents === win.webContents) return false
      return contents.getURL().startsWith(origin)
    })
  const pageOfPath = (path) =>
    pages().find((contents) => new URL(contents.getURL()).pathname === path)
  const pageState = (contents) => contents.executeJavaScript(PAGE_STATE)
  const pointAtPage = async ({ contents, selector, bounds, input }) => {
    const rect = await rectIn({ contents, selector })
    assert(rect !== null, `missing page element ${selector}`)
    const state = await host()
    assert(state.slot !== null, 'missing native browser slot')
    const zoom = contents.getZoomLevel ? contents.getZoomLevel() : 0
    const scale = 1.2 ** zoom
    const point = { x: state.slot.x + rect.cx * scale, y: state.slot.y + rect.cy * scale }
    if (bounds !== undefined) {
      const box = bounds()
      const inside = point.x >= 0 && point.y >= 0 && point.x <= box.width && point.y <= box.height
      assert(
        inside,
        `page point ${JSON.stringify(point)} is outside content bounds ${JSON.stringify(box)}`,
      )
    }
    await contents.executeJavaScript(POINTER_SPY)
    await waitFor({
      read: async () => {
        await input.hover({ x: point.x - 3, y: point.y })
        await input.hover(point)
        const seen = await contents.executeJavaScript(POINTER_SEEN)
        return seen !== null && Math.abs(seen.x - rect.cx) <= 3 && Math.abs(seen.y - rect.cy) <= 3
      },
      message: `the page never saw the OS pointer over ${selector}`,
    })
    return point
  }
  return {
    host,
    waitFor,
    rectOf,
    rectOfText,
    rectIn,
    pages,
    pageOfPath,
    pageState,
    pointAtPage,
  }
}
