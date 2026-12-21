import { sendCdp, subscribeCdp } from './browser-cdp.js'

// A synthetic drag on a draggable element makes Chromium start a platform drag, which blocks the
// main process and swallows the next action's input on macOS, so the drag is intercepted and then
// completed with CDP drag events at the drop point, as Puppeteer's dragAndDrop does:
// https://chromedevtools.github.io/devtools-protocol/tot/Input/#method-setInterceptDrags
const INTERCEPT = 'Input.setInterceptDrags'

const INTERCEPTED = 'Input.dragIntercepted'

const DISPATCH = 'Input.dispatchDragEvent'

const DROP_TYPES = ['dragEnter', 'dragOver', 'drop']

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

const dragEventOf = ({ webContents, sessionId, type, x, y, data }) =>
  quietSend({
    webContents,
    method: DISPATCH,
    params: { type, x: Math.round(x), y: Math.round(y), data },
    sessionId,
  })

export const dragInterceptOf = async ({ webContents, sessionId, waitMs = 0 }) => {
  let dragged
  let waiters = []
  const arrivedOf = () => new Promise((resolve) => waiters.push(resolve))
  const arrive = () => {
    const pending = waiters
    waiters = []
    for (const resolve of pending) resolve()
  }
  const unsubscribe = await subscribeCdp({
    webContents,
    handler: (event) => {
      if (event.method !== INTERCEPTED) return
      dragged = event.params?.data
      arrive()
    },
  })
  const enabled = await quietSend({
    webContents,
    method: INTERCEPT,
    params: { enabled: true },
    sessionId,
  })
  const takeOf = async ({ wait }) => {
    if (enabled !== true) return undefined
    await drainedOf({ webContents, sessionId })
    if (wait && dragged === undefined) {
      const arrived = arrivedOf()
      let timer
      const timedOut = new Promise((resolve) => {
        timer = setTimeout(resolve, waitMs)
      })
      await Promise.race([arrived, timedOut])
      clearTimeout(timer)
    }
    const data = dragged
    dragged = undefined
    return data
  }
  let waited = false
  const completeAt = async ({ x, y }) => {
    const data = await takeOf({ wait: true })
    waited = true
    if (data === undefined) return false
    for (const type of DROP_TYPES) {
      const sent = await dragEventOf({ webContents, sessionId, type, x, y, data })
      if (sent) continue
      dragged = data
      return false
    }
    return true
  }
  const cancelAt = async ({ x, y }) => {
    const data = await takeOf({ wait: !waited })
    if (data === undefined) return
    await dragEventOf({ webContents, sessionId, type: 'dragCancel', x, y, data })
  }
  const release = async () => {
    unsubscribe()
    if (enabled !== true) return
    await quietSend({ webContents, method: INTERCEPT, params: { enabled: false }, sessionId })
  }
  return { cancelAt, completeAt, release }
}
