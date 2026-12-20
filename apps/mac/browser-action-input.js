import { BrowserActionError, createGuard, delay } from './browser-action-page.js'
import { viewportOf } from './browser-action-world.js'
import {
  dispatchBackspaceOf,
  dispatchMouseOf,
  dispatchTextOf,
  focusedInputSessionOf,
} from './browser-cdp-input.js'
import { pageScaleOf } from './pane-emulation.js'

export const MOVE_LEAD_MS = 420
export const CLICK_LEAD_MS = 40

const sendingKeys = new WeakSet()

export const sendingBrowserKey = (contents) => sendingKeys.has(contents)

export const addSendingKey = (contents) => sendingKeys.add(contents)

export const removeSendingKey = (contents) => sendingKeys.delete(contents)

export const announce = ({ onPointer, phase, point }) => {
  if (typeof onPointer !== 'function') return
  try {
    onPointer({ phase, x: point.x, y: point.y })
  } catch {
    return
  }
}

export const pointOf = async ({ webContents, x, y, signal, input }) => {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new BrowserActionError('A position on the page is required')
  }
  const size = await viewportOf({ webContents, signal })
  if (x < 0 || y < 0 || x >= size.width || y >= size.height) {
    throw new BrowserActionError('The position is outside the page viewport')
  }
  return { x, y, size, input: input?.input }
}

export const centerOf = (size) => ({ x: size.width / 2, y: size.height / 2 })

const sendAt = ({ webContents, type, point, extra }) => {
  const zoom = pageScaleOf(webContents)
  webContents.sendInputEvent({
    type,
    x: Math.round(point.x * zoom),
    y: Math.round(point.y * zoom),
    ...extra,
  })
}

export const dispatchAt = async ({ webContents, type, point, extra }) => {
  const local = point.input
  if (local === undefined) {
    sendAt({ webContents, type, point, extra })
    return
  }
  await dispatchMouseOf({
    webContents,
    sessionId: local.sessionId,
    type,
    x: local.x,
    y: local.y,
    button: extra?.button,
    clickCount: extra?.clickCount,
    buttons: extra?.buttons,
    deltaX: extra?.deltaX,
    deltaY: extra?.deltaY,
  })
}

export const leadDelay = async ({ ms, animate, signal }) => {
  if (animate === false) return
  await delay(ms, signal)
}

export const movePointer = async ({ webContents, point, signal, onPointer, guard, animate }) => {
  announce({ onPointer, phase: 'move', point })
  await leadDelay({ ms: MOVE_LEAD_MS, animate, signal })
  guard.check()
  await dispatchAt({ webContents, type: 'mouseMove', point })
}

export const sameSpot = (a, b) =>
  Math.round(a.x) === Math.round(b.x) && Math.round(a.y) === Math.round(b.y)

const invert = (delta) => (delta === 0 ? 0 : -delta)

export const scrollBy = async ({ webContents, input, signal, onPointer, animate }) => {
  const deltaX = Number(input?.deltaX ?? 0)
  const deltaY = Number(input?.deltaY ?? 0)
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) {
    throw new BrowserActionError('A scroll distance is required')
  }
  if (deltaX === 0 && deltaY === 0) {
    throw new BrowserActionError('A scroll distance is required')
  }
  const guard = createGuard({ webContents, signal })
  try {
    guard.check()
    const point =
      input?.x === undefined || input?.y === undefined
        ? centerOf(await viewportOf({ webContents, signal }))
        : await pointOf({ webContents, x: input.x, y: input.y, signal, input })
    guard.check()
    await movePointer({ webContents, point, signal, onPointer, guard, animate })
    guard.check()
    const zoom = pageScaleOf(webContents)
    if (point.input === undefined)
      sendAt({
        webContents,
        type: 'mouseWheel',
        point,
        extra: {
          deltaX: invert(deltaX) * zoom,
          deltaY: invert(deltaY) * zoom,
          canScroll: true,
        },
      })
    else
      await dispatchMouseOf({
        webContents,
        sessionId: point.input.sessionId,
        type: 'mouseWheel',
        x: point.input.x,
        y: point.input.y,
        deltaX: invert(deltaX),
        deltaY: invert(deltaY),
      })
    return { message: `Scrolled ${deltaX}, ${deltaY}`, deltaX, deltaY }
  } finally {
    guard.release()
  }
}

export const insertText = async ({ webContents, text, input }) => {
  const sessionId = input?.sessionId
  if (sessionId === undefined) {
    await webContents.insertText(text)
    return
  }
  await dispatchTextOf({ webContents, sessionId, text })
}

export const clearText = async ({ webContents, input }) => {
  const sessionId = input?.sessionId
  if (sessionId === undefined) {
    if (typeof webContents.delete === 'function') webContents.delete()
    return
  }
  await dispatchBackspaceOf({ webContents, sessionId })
}

export const typeText = async ({ webContents, input, signal }) => {
  const text = input?.text
  if (typeof text !== 'string' || text === '') {
    throw new BrowserActionError('Text is required')
  }
  const guard = createGuard({ webContents, signal })
  try {
    guard.check()
    const sessionId = await focusedInputSessionOf({ webContents })
    if (sessionId === undefined) webContents.focus?.()
    guard.check()
    await insertText({
      webContents,
      text,
      input: sessionId === undefined ? undefined : { sessionId },
    })
    return `Typed ${text.length} character${text.length === 1 ? '' : 's'}`
  } finally {
    guard.release()
  }
}
