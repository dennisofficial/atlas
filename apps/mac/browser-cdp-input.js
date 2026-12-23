import { asAgentKey, asAgentPointer } from './browser-agent-input.js'
import { cdpStateOf, sendCdp } from './browser-cdp.js'
import { coordinateRootOf, frameStateOf } from './browser-cdp-frames.js'

export const EInputKind = Object.freeze({
  Move: 'mouseMoved',
  Press: 'mousePressed',
  Release: 'mouseReleased',
  Wheel: 'mouseWheel',
})

const MOUSE_TYPE = Object.freeze({
  mouseMove: EInputKind.Move,
  mouseDown: EInputKind.Press,
  mouseUp: EInputKind.Release,
  mouseWheel: EInputKind.Wheel,
})

export const inputSessionOf = ({ frameState, frameId }) => {
  const root = coordinateRootOf({ frameState, frameId })
  if (root === undefined) return undefined
  if (root.frameId === frameState.mainFrameId) return undefined
  return root.sessionId
}

export const dispatchMouseOf = async ({
  webContents,
  sessionId,
  type,
  x,
  y,
  button,
  clickCount,
  buttons,
  deltaX,
  deltaY,
}) => {
  const params = { type: MOUSE_TYPE[type] ?? type, x, y }
  if (button === 'left' || button === 'right' || button === 'middle') params.button = button
  if (clickCount !== undefined) params.clickCount = clickCount
  if (buttons !== undefined) params.buttons = buttons
  if (deltaX !== undefined) params.deltaX = deltaX
  if (deltaY !== undefined) params.deltaY = deltaY
  await asAgentPointer({
    contents: webContents,
    send: () => sendCdp({ webContents, method: 'Input.dispatchMouseEvent', params, sessionId }),
  })
}

export const dispatchTextOf = async ({ webContents, sessionId, text }) => {
  if (text === '') return
  await sendCdp({ webContents, method: 'Input.insertText', params: { text }, sessionId })
}

export const dispatchKeyEventOf = ({ webContents, sessionId, params }) =>
  asAgentKey({
    contents: webContents,
    key: params.key,
    send: () => sendCdp({ webContents, method: 'Input.dispatchKeyEvent', params, sessionId }),
  })

const KEY_EVENTS = Object.freeze({
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  Delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  Home: { key: 'Home', code: 'Home', keyCode: 36 },
  End: { key: 'End', code: 'End', keyCode: 35 },
  PageUp: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  PageDown: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
})

export const dispatchKeyOf = async ({ webContents, sessionId, keyCode }) => {
  const known = KEY_EVENTS[keyCode] ?? KEY_EVENTS[String(keyCode)]
  if (known === undefined) return false
  const base = {
    key: known.key,
    code: known.code,
    windowsVirtualKeyCode: known.keyCode,
    nativeVirtualKeyCode: known.keyCode,
  }
  await dispatchKeyEventOf({
    webContents,
    sessionId,
    params: { ...base, type: 'keyDown', ...(known.text === undefined ? {} : { text: known.text }) },
  })
  await dispatchKeyEventOf({ webContents, sessionId, params: { ...base, type: 'keyUp' } })
  return true
}

export const dispatchBackspaceOf = async ({ webContents, sessionId }) =>
  dispatchKeyOf({ webContents, sessionId, keyCode: 'Backspace' })

export const focusedInputSessionOf = async ({ webContents }) => {
  if (cdpStateOf(webContents) !== 'attached') return undefined
  const frameState = await frameStateOf({ webContents })
  if (frameState.mainFrameId === undefined) return undefined
  for (const sessionId of [...frameState.cdp.childSessions]) {
    try {
      const answer = await frameState.cdp.send(
        'Runtime.evaluate',
        { expression: 'document.hasFocus()', returnByValue: true },
        sessionId,
      )
      if (answer?.result?.value === true) return sessionId
    } catch {}
  }
  return undefined
}
