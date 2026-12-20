import { sendCdp, subscribeCdp } from './browser-cdp.js'

// A synthetic drag on a draggable element makes Chromium start a platform drag, which blocks the
// main process and swallows the next action's input on macOS, so the drag is intercepted and
// cancelled instead: https://chromedevtools.github.io/devtools-protocol/tot/Input/#method-setInterceptDrags
const INTERCEPT = 'Input.setInterceptDrags'

const INTERCEPTED = 'Input.dragIntercepted'

const DISPATCH = 'Input.dispatchDragEvent'

const quietSend = async ({ webContents, method, params, sessionId }) => {
  try {
    await sendCdp({ webContents, method, params, sessionId })
    return true
  } catch {
    return false
  }
}

const drainedOf = ({ webContents, sessionId }) =>
  quietSend({
    webContents,
    method: 'Runtime.evaluate',
    params: { expression: '1', returnByValue: true },
    sessionId,
  })

export const dragInterceptOf = async ({ webContents, sessionId }) => {
  let dragged
  const unsubscribe = await subscribeCdp({
    webContents,
    handler: (event) => {
      if (event.method !== INTERCEPTED) return
      dragged = event.params?.data
    },
  })
  const enabled = await quietSend({
    webContents,
    method: INTERCEPT,
    params: { enabled: true },
    sessionId,
  })
  const cancelAt = async ({ x, y }) => {
    if (enabled !== true) return
    await drainedOf({ webContents, sessionId })
    const data = dragged
    dragged = undefined
    if (data === undefined) return
    await quietSend({
      webContents,
      method: DISPATCH,
      params: { type: 'dragCancel', x: Math.round(x), y: Math.round(y), data },
      sessionId,
    })
  }
  const release = async () => {
    unsubscribe()
    if (enabled !== true) return
    await quietSend({ webContents, method: INTERCEPT, params: { enabled: false }, sessionId })
  }
  return { cancelAt, release }
}
