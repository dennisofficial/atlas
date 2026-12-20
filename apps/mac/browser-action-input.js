import { BrowserActionError, createGuard, delay, destroyedOf } from './browser-action-page.js'
import { viewportOf } from './browser-action-world.js'
import { pageScaleOf } from './pane-emulation.js'

export const MOVE_LEAD_MS = 420
export const CLICK_LEAD_MS = 40

const sendingKeys = new WeakSet()

export const sendingBrowserKey = (contents) => sendingKeys.has(contents)

const KEY_CODES = {
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Escape: 'Escape',
  Delete: 'Delete',
  Space: 'Space',
  ' ': 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Up: 'Up',
  Down: 'Down',
  Left: 'Left',
  Right: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
}

const announce = ({ onPointer, phase, point }) => {
  if (typeof onPointer !== 'function') return
  try {
    onPointer({ phase, x: point.x, y: point.y })
  } catch {
    return
  }
}

const pointOf = async ({ webContents, x, y, signal }) => {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new BrowserActionError('A position on the page is required')
  }
  const size = await viewportOf({ webContents, signal })
  if (x < 0 || y < 0 || x >= size.width || y >= size.height) {
    throw new BrowserActionError('The position is outside the page viewport')
  }
  return { x, y, size }
}

const centerOf = (size) => ({ x: size.width / 2, y: size.height / 2 })

const sendAt = ({ webContents, type, point, extra }) => {
  const zoom = pageScaleOf(webContents)
  webContents.sendInputEvent({
    type,
    x: Math.round(point.x * zoom),
    y: Math.round(point.y * zoom),
    ...extra,
  })
}

const leadDelay = async ({ ms, animate, signal }) => {
  if (animate === false) return
  await delay(ms, signal)
}

const movePointer = async ({ webContents, point, signal, onPointer, guard, animate }) => {
  announce({ onPointer, phase: 'move', point })
  await leadDelay({ ms: MOVE_LEAD_MS, animate, signal })
  guard.check()
  sendAt({ webContents, type: 'mouseMove', point })
}

const sameSpot = (a, b) =>
  Math.round(a.x) === Math.round(b.x) && Math.round(a.y) === Math.round(b.y)

export const clickAt = async ({ webContents, input, signal, onPointer, animate, aim }) => {
  const guard = createGuard({ webContents, signal })
  try {
    guard.check()
    const start = await pointOf({ webContents, x: input?.x, y: input?.y, signal })
    guard.check()
    await movePointer({ webContents, point: start, signal, onPointer, guard, animate })
    guard.check()
    announce({ onPointer, phase: 'click', point: start })
    await leadDelay({ ms: CLICK_LEAD_MS, animate, signal })
    guard.check()
    const aimed = aim === undefined ? start : await aim()
    guard.check()
    const point = sameSpot(aimed, start) ? start : aimed
    if (point !== start) {
      announce({ onPointer, phase: 'move', point })
      sendAt({ webContents, type: 'mouseMove', point })
      announce({ onPointer, phase: 'click', point })
    }
    let pressed = false
    try {
      sendAt({
        webContents,
        type: 'mouseDown',
        point,
        extra: { button: 'left', clickCount: 1 },
      })
      pressed = true
      sendAt({
        webContents,
        type: 'mouseUp',
        point,
        extra: { button: 'left', clickCount: 1 },
      })
      pressed = false
    } finally {
      if (pressed && !destroyedOf(webContents)) {
        sendAt({
          webContents,
          type: 'mouseUp',
          point,
          extra: { button: 'left', clickCount: 1 },
        })
      }
    }
    return { message: `Clicked ${Math.round(point.x)}, ${Math.round(point.y)}`, point }
  } finally {
    guard.release()
  }
}

export const hoverAt = async ({ webContents, input, signal, onPointer, animate }) => {
  const guard = createGuard({ webContents, signal })
  try {
    guard.check()
    const point = await pointOf({ webContents, x: input?.x, y: input?.y, signal })
    guard.check()
    await movePointer({ webContents, point, signal, onPointer, guard, animate })
    guard.check()
    return { message: `Moved to ${Math.round(point.x)}, ${Math.round(point.y)}`, point }
  } finally {
    guard.release()
  }
}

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
        : await pointOf({ webContents, x: input.x, y: input.y, signal })
    guard.check()
    await movePointer({ webContents, point, signal, onPointer, guard, animate })
    guard.check()
    const zoom = pageScaleOf(webContents)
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
    return { message: `Scrolled ${deltaX}, ${deltaY}`, deltaX, deltaY }
  } finally {
    guard.release()
  }
}

export const typeText = async ({ webContents, input, signal }) => {
  const text = input?.text
  if (typeof text !== 'string' || text === '') {
    throw new BrowserActionError('Text is required')
  }
  const guard = createGuard({ webContents, signal })
  try {
    guard.check()
    webContents.focus?.()
    guard.check()
    await webContents.insertText(text)
    return `Typed ${text.length} character${text.length === 1 ? '' : 's'}`
  } finally {
    guard.release()
  }
}

export const pressKey = async ({ webContents, input, signal }) => {
  const name = input?.key
  const keyCode =
    typeof name === 'string' && Object.hasOwn(KEY_CODES, name) ? KEY_CODES[name] : undefined
  if (keyCode === undefined) throw new BrowserActionError('That key is not supported')
  const guard = createGuard({ webContents, signal })
  try {
    guard.check()
    webContents.focus?.()
    guard.check()
    sendingKeys.add(webContents)
    try {
      webContents.sendInputEvent({ type: 'keyDown', keyCode })
      try {
        if (keyCode === 'Enter' || keyCode === 'Space') {
          guard.check()
          webContents.sendInputEvent({ type: 'char', keyCode: keyCode === 'Enter' ? '\r' : ' ' })
        }
      } finally {
        if (!destroyedOf(webContents)) webContents.sendInputEvent({ type: 'keyUp', keyCode })
      }
    } finally {
      sendingKeys.delete(webContents)
    }
    return `Pressed ${name}`
  } finally {
    guard.release()
  }
}
