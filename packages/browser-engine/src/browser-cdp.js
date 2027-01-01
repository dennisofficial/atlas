import { BrowserActionError, destroyedOf } from './browser-action-page.js'
import { eventLogOf, noteCdpEvent } from './browser-cdp-events.js'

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

export const cdpStateOf = (page) => {
  const known = sessions.get(page)
  if (known === undefined || known.state !== STATE.Attached) return STATE.Detached
  return STATE.Attached
}

const sendOf =
  (record) =>
  async (method, params = {}, sessionId) => {
    try {
      return await record.page.send({ method, params, sessionId })
    } catch (error) {
      if (record.state !== STATE.Attached || destroyedOf(record.page)) throw unavailable()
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
  for (const release of record.releases.splice(0)) release()
}

const handleDetachOf = (record) => () => {
  record.state = STATE.Detached
  record.childSessions.clear()
  record.childPrep.clear()
  sessions.delete(record.page)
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

const handleMessageOf =
  (record) =>
  ({ method, params, sessionId }) => {
    noteCdpEvent({ page: record.page, method, params, sessionId })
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

const attachOf = async (page) => {
  if (destroyedOf(page)) throw unavailable()
  const record = {
    page,
    state: STATE.Attached,
    childSessions: new Set(),
    childPrep: new Map(),
    handlers: new Set(),
    releases: [],
    send: undefined,
  }
  record.send = sendOf(record)
  sessions.set(page, record)
  try {
    record.releases.push(
      page.onMessage(handleMessageOf(record)),
      page.onDetach(handleDetachOf(record)),
    )
    page.attach()
  } catch (error) {
    sessions.delete(page)
    releaseListeners(record)
    throw new BrowserActionError(
      `The page could not be inspected: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (!watched.has(page)) {
    watched.add(page)
    page.onDestroyed(() => {
      const current = sessions.get(page)
      if (current !== undefined) {
        current.state = STATE.Detached
        sessions.delete(page)
        releaseListeners(current)
      }
    })
  }
  try {
    await enableOf({ send: record.send, sessionId: undefined })
  } catch (error) {
    if (record.state === STATE.Attached) {
      record.state = STATE.Detached
      sessions.delete(page)
      releaseListeners(record)
    }
    if (error instanceof BrowserActionError) throw error
    throw new BrowserActionError('The page could not be inspected')
  }
  return record
}

export const cdpOf = async (page) => {
  const known = sessions.get(page)
  if (known !== undefined && known.state === STATE.Attached) return known
  return attachOf(page)
}

export const sendCdp = async ({ page, method, params = {}, sessionId }) => {
  const record = await cdpOf(page)
  return record.send(method, params, sessionId)
}

export const subscribeCdp = async ({ page, handler }) => {
  const record = await cdpOf(page)
  record.handlers.add(handler)
  return () => record.handlers.delete(handler)
}

export const settleChildSessions = async (record) => {
  const pending = [...record.childPrep.values()]
  if (pending.length === 0) return
  await Promise.all(pending)
}

export const answerDialog = async ({ page, accept, text }) => {
  const record = await cdpOf(page)
  const log = eventLogOf({ page })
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

export const detachCdp = (page) => {
  try {
    page.detach()
  } catch {
    return
  }
}
