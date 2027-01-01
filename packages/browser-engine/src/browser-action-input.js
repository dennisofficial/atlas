import { BrowserActionError, createGuard, delay } from './browser-action-page.js'
import { viewportOf } from './browser-action-world.js'
import {
  dispatchBackspaceOf,
  dispatchMouseOf,
  dispatchTextOf,
  focusedInputSessionOf,
} from './browser-cdp-input.js'

export const MOVE_LEAD_MS = 120
export const CLICK_LEAD_MS = 20

export const announce = ({ onPointer, phase, point }) => {
  if (typeof onPointer !== 'function') return
  try {
    onPointer({ phase, x: point.x, y: point.y })
  } catch {
    return
  }
}

export const pointOf = async ({ page, x, y, signal, input }) => {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new BrowserActionError('A position on the page is required')
  }
  const size = await viewportOf({ page, signal })
  if (x < 0 || y < 0 || x >= size.width || y >= size.height) {
    throw new BrowserActionError('The position is outside the page viewport')
  }
  return { x, y, size, input: input?.input }
}

export const centerOf = (size) => ({ x: size.width / 2, y: size.height / 2 })

const sendAt = ({ page, type, point, extra }) =>
  page.sendMouse({ type, x: point.x, y: point.y, ...extra })

export const dispatchAt = async ({ page, type, point, extra }) => {
  const local = point.input
  if (local === undefined) {
    await sendAt({ page, type, point, extra })
    return
  }
  await dispatchMouseOf({
    page,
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

export const movePointer = async ({ page, point, signal, onPointer, guard, animate }) => {
  announce({ onPointer, phase: 'move', point })
  await leadDelay({ ms: MOVE_LEAD_MS, animate, signal })
  guard.check()
  await dispatchAt({ page, type: 'mouseMove', point })
}

export const sameSpot = (a, b) =>
  Math.round(a.x) === Math.round(b.x) && Math.round(a.y) === Math.round(b.y)

const invert = (delta) => (delta === 0 ? 0 : -delta)

export const scrollBy = async ({ page, input, signal, onPointer, animate }) => {
  const deltaX = Number(input?.deltaX ?? 0)
  const deltaY = Number(input?.deltaY ?? 0)
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) {
    throw new BrowserActionError('A scroll distance is required')
  }
  if (deltaX === 0 && deltaY === 0) {
    throw new BrowserActionError('A scroll distance is required')
  }
  const guard = createGuard({ page, signal })
  try {
    guard.check()
    const point =
      input?.x === undefined || input?.y === undefined
        ? centerOf(await viewportOf({ page, signal }))
        : await pointOf({ page, x: input.x, y: input.y, signal, input })
    guard.check()
    await movePointer({ page, point, signal, onPointer, guard, animate })
    guard.check()
    if (point.input === undefined)
      await sendAt({ page, type: 'mouseWheel', point, extra: { deltaX, deltaY } })
    else
      await dispatchMouseOf({
        page,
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

export const insertText = ({ page, text, input }) =>
  dispatchTextOf({ page, sessionId: input?.sessionId, text })

export const clearText = async ({ page, input }) => {
  const sessionId = input?.sessionId
  if (sessionId === undefined) {
    await page.deleteSelection()
    return
  }
  await dispatchBackspaceOf({ page, sessionId })
}

export const typeText = async ({ page, input, signal }) => {
  const text = input?.text
  if (typeof text !== 'string' || text === '') {
    throw new BrowserActionError('Text is required')
  }
  const guard = createGuard({ page, signal })
  try {
    guard.check()
    const sessionId = await focusedInputSessionOf({ page })
    guard.check()
    await insertText({ page, text, input: { sessionId } })
    return `Typed ${text.length} character${text.length === 1 ? '' : 's'}`
  } finally {
    guard.release()
  }
}
