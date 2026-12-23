import { BrowserActionError } from './browser-action-page.js'
import { eventLogOf, noteCdpEvent } from './browser-cdp-events.js'

export const CDP_VERSION = '1.3'

export const CDP_DOMAINS = [
  'Page.enable',
  'Runtime.enable',
  'DOM.enable',
  'Accessibility.enable',
  'Network.enable',
  'Log.enable',
]

const AUTO_ATTACH = Object.freeze({
  autoAttach: true,
  waitForDebuggerOnStart: false,
  flatten: true,
})

const STATE = Object.freeze({ Attached: 'attached', Detached: 'detached' })

const sessions = new WeakMap()

const watched = new WeakSet()

const unavailable = () => new BrowserActionError('The page could not be read')

const debuggerOf = (webContents) => {
  if (webContents === undefined || webContents === null) return undefined
  try {
    return webContents.debugger
  } catch {
    return undefined
  }
}

export const cdpStateOf = (webContents) => {
  const known = sessions.get(webContents)
  if (known === undefined || known.state !== STATE.Attached) return STATE.Detached
  return STATE.Attached
}

const sendOf =
  (record) =>
  async (method, params = {}, sessionId) => {
    const debugger_ = debuggerOf(record.webContents)
    if (debugger_ === undefined) throw unavailable()
    try {
      return sessionId === undefined
        ? await debugger_.sendCommand(method, params)
        : await debugger_.sendCommand(method, params, sessionId)
    } catch (error) {
      if (record.state !== STATE.Attached) throw unavailable()
      throw error
    }
  }

const SETUP = [
  ...CDP_DOMAINS.map((method) => ({ method, params: {} })),
  { method: 'Emulation.setFocusEmulationEnabled', params: { enabled: true } },
  { method: 'Target.setAutoAttach', params: AUTO_ATTACH },
]

const enableOf = async ({ send, sessionId }) => {
  for (const { method, params } of SETUP) await send(method, params, sessionId)
}

const enableChildOf = async ({ send, sessionId }) => {
  const answers = await Promise.allSettled(
    SETUP.map(({ method, params }) => send(method, params, sessionId)),
  )
  return answers.some((answer) => answer.status === 'fulfilled')
}

const prepareChild = ({ record, sessionId }) => {
  const run = async () => {
    try {
      return await enableChildOf({ send: record.send, sessionId })
    } catch {
      return false
    }
  }
  const preparation = run()
  record.childPrep.set(sessionId, preparation)
  return preparation
}

const releaseListeners = (record) => {
  const debugger_ = debuggerOf(record.webContents)
  if (debugger_ === undefined) return
  try {
    debugger_.removeListener('message', record.handleMessage)
    debugger_.removeListener('detach', record.handleDetach)
  } catch {
    return
  }
}

const handleDetachOf = (record) => () => {
  record.state = STATE.Detached
  record.childSessions.clear()
  record.childPrep.clear()
  sessions.delete(record.webContents)
  releaseListeners(record)
  for (const handler of record.handlers) {
    try {
      handler({ method: 'Atlas.detached', params: {}, sessionId: undefined })
    } catch {}
  }
}

const ANSWER = 'Page.handleJavaScriptDialog'

const answerOn = async ({ record, accept, text, sessionId }) => {
  try {
    await record.send(ANSWER, { accept, promptText: text }, sessionId)
    return true
  } catch {
    return false
  }
}

export const answerAnywhere = async ({ record, accept, text, sessionId }) => {
  if (await answerOn({ record, accept, text, sessionId })) return true
  if (sessionId === undefined) return false
  return answerOn({ record, accept, text, sessionId: undefined })
}

const acceptAlertOf = ({ record, sessionId }) => {
  answerAnywhere({ record, accept: true, sessionId }).catch(() => undefined)
}

const handleMessageOf = (record) => (_event, method, params, sessionId) => {
  noteCdpEvent({ webContents: record.webContents, method, params, sessionId })
  if (method === 'Page.javascriptDialogOpening' && params?.type === 'alert')
    acceptAlertOf({ record, sessionId })
  if (method === 'Target.attachedToTarget' && typeof params?.sessionId === 'string') {
    record.childSessions.add(params.sessionId)
    prepareChild({ record, sessionId: params.sessionId })
  }
  if (method === 'Target.detachedFromTarget' && typeof params?.sessionId === 'string') {
    record.childSessions.delete(params.sessionId)
    record.childPrep.delete(params.sessionId)
  }
  for (const handler of record.handlers) {
    try {
      handler({ method, params, sessionId })
    } catch {}
  }
}

const attachOf = async (webContents) => {
  const debugger_ = debuggerOf(webContents)
  if (debugger_ === undefined) throw unavailable()
  const record = {
    webContents,
    state: STATE.Attached,
    childSessions: new Set(),
    childPrep: new Map(),
    handlers: new Set(),
    send: undefined,
    handleMessage: undefined,
    handleDetach: undefined,
  }
  record.send = sendOf(record)
  record.handleMessage = handleMessageOf(record)
  record.handleDetach = handleDetachOf(record)
  sessions.set(webContents, record)
  try {
    if (debugger_.isAttached() !== true) debugger_.attach(CDP_VERSION)
  } catch (error) {
    sessions.delete(webContents)
    throw new BrowserActionError(
      `The page could not be inspected: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  debugger_.on('message', record.handleMessage)
  debugger_.on('detach', record.handleDetach)
  if (!watched.has(webContents)) {
    watched.add(webContents)
    webContents.once?.('destroyed', () => {
      const current = sessions.get(webContents)
      if (current !== undefined) {
        current.state = STATE.Detached
        sessions.delete(webContents)
        releaseListeners(current)
      }
    })
  }
  try {
    await enableOf({ send: record.send, sessionId: undefined })
  } catch (error) {
    if (record.state === STATE.Attached) {
      record.state = STATE.Detached
      sessions.delete(webContents)
      releaseListeners(record)
    }
    if (error instanceof BrowserActionError) throw error
    throw new BrowserActionError('The page could not be inspected')
  }
  return record
}

export const cdpOf = async (webContents) => {
  const known = sessions.get(webContents)
  if (known !== undefined && known.state === STATE.Attached) return known
  return attachOf(webContents)
}

export const sendCdp = async ({ webContents, method, params = {}, sessionId }) => {
  const record = await cdpOf(webContents)
  return record.send(method, params, sessionId)
}

export const subscribeCdp = async ({ webContents, handler }) => {
  const record = await cdpOf(webContents)
  record.handlers.add(handler)
  return () => record.handlers.delete(handler)
}

export const settleChildSessions = async (record) => {
  const pending = [...record.childPrep.values()]
  if (pending.length === 0) return
  await Promise.all(pending)
}

export const answerDialog = async ({ webContents, accept, text }) => {
  const record = await cdpOf(webContents)
  const log = eventLogOf({ webContents })
  const dialog = log.dialog()
  const answered = await answerAnywhere({
    record,
    accept: accept === true,
    text: typeof text === 'string' ? text : undefined,
    sessionId: dialog?.sessionId,
  })
  if (!answered) {
    log.clearDialog()
    return false
  }
  log.clearDialog()
  return true
}

export const detachCdp = (webContents) => {
  const debugger_ = debuggerOf(webContents)
  if (debugger_ === undefined) return
  try {
    if (debugger_.isAttached() === true) debugger_.detach()
  } catch {
    return
  }
}
