import { createAnsweredCalls, outboundOf, resultOf } from './browser-control-calls.js'
import { SIGN_IN_ACTIONS, inputProblemOf, pageUrlOf } from './browser-control-input.js'
import { createOpenCall } from './browser-control-open.js'
import { createRuns } from './browser-control-run.js'
import { createPerform } from './browser-control-perform.js'
import { tabsMessageOf, withPopupNote } from './browser-control-report.js'
import { sessionIdOfPane } from './pane-command.js'
import { pageScaleOf } from './pane-emulation.js'
import { tabIdOf } from './pane-state.js'

const OPEN_APPEAR_MS = 5000

const TAKEN_OVER = 'Browser control is taken over on this Mac'

const NO_PAGE_URL = new Set(['close', 'console', 'network', 'dialog'])

const failureOf = (message) => ({ ok: false, message })

export function createBrowserControl({
  panes,
  run,
  openTab,
  send = () => undefined,
  signInsOf = () => () => failureOf('This Atlas build cannot copy sign-ins'),
  openAppearMs = OPEN_APPEAR_MS,
}) {
  const activeOf = new Map()
  let humanId
  let shownId
  const answered = createAnsweredCalls()
  const waiters = new Set()

  const emit = (activity) => {
    try {
      send(activity)
    } catch {
      return
    }
  }

  const checkWaiters = () => {
    for (const waiter of [...waiters]) waiter()
  }

  const callOnPane = (paneId) => {
    for (const call of activeOf.values()) {
      if (call.activeId === paneId || call.id === paneId) return call
    }
    return undefined
  }

  const stopCall = (call, reason) => {
    call.reason ??= reason
    call.controller.abort()
  }

  const cancelPane = (paneId, reason) => {
    const call = callOnPane(paneId)
    if (call !== undefined) stopCall(call, reason)
  }

  const releaseHuman = (id) => {
    if (humanId !== id) return
    humanId = undefined
    emit({ id, kind: 'control', human: false })
  }

  const tabsOf = (sessionId) =>
    tabsMessageOf({
      tabs: panes.tabsOf(sessionId),
      humanId,
      activeId: activeOf.get(sessionId)?.id,
    })

  const missingTabOf = ({ sessionId, message }) => ({
    message: `${message}. ${tabsOf(sessionId).message}`,
  })

  const targetOf = (request, input) => {
    const target = panes.targetOf({ sessionId: request.sessionId, tabId: input.tabId })
    if (target === undefined)
      return missingTabOf({ sessionId: request.sessionId, message: 'That browser tab is not open' })
    if (!target.current)
      return missingTabOf({
        sessionId: request.sessionId,
        message: 'That browser tab is no longer open',
      })
    if (NO_PAGE_URL.has(input.action)) {
      return { entry: target.entry, presented: target.presented === true }
    }
    const page = pageUrlOf(target.entry.pane.view.webContents)
    if (page === undefined || (page.protocol !== 'https:' && page.protocol !== 'http:')) {
      return { message: 'Atlas only controls http and https pages' }
    }
    return { entry: target.entry, presented: target.presented === true }
  }

  const available = ({ sessionId, tabId }) => {
    const target = panes.targetOf({ sessionId, tabId })
    return target !== undefined && target.current === true
  }

  const awaitTarget = ({ sessionId, tabId, signal, ms = openAppearMs }) =>
    new Promise((resolve) => {
      let timer
      let done = false
      const finish = (value) => {
        if (done) return
        done = true
        clearTimeout(timer)
        waiters.delete(check)
        signal?.removeEventListener?.('abort', onAbort)
        resolve(value)
      }
      const check = () => {
        if (available({ sessionId, tabId })) finish(true)
      }
      const onAbort = () => finish(false)
      timer = setTimeout(() => finish(available({ sessionId, tabId })), ms)
      waiters.add(check)
      if (signal?.aborted === true) {
        finish(false)
        return
      }
      signal?.addEventListener?.('abort', onAbort, { once: true })
      check()
    })

  const perform = createPerform({ run })

  const startOf = ({ call, id, tabId, host, onStarted }) => {
    try {
      onStarted({ tabId, host })
    } catch {
      return false
    }
    call.id = id
    emit({ id, kind: 'start', human: false, callId: call.callId })
    return true
  }

  const pointerOf =
    ({ id, call, webContents }) =>
    ({ phase, x, y }) => {
      if (call.signal.aborted) return
      const zoom = pageScaleOf(webContents)
      emit({
        id,
        kind: phase === 'click' ? 'click' : 'move',
        x: x * zoom,
        y: y * zoom,
        human: false,
        callId: call.callId,
      })
    }

  const takenOverOnSession = (sessionId) =>
    humanId !== undefined && sessionIdOfPane(humanId) === sessionId ? TAKEN_OVER : undefined

  const { actCall, batchCall } = createRuns({
    panes,
    targetOf,
    perform,
    pointerOf,
    startOf,
    humanIdOf: () => humanId,
    takenOverMessage: TAKEN_OVER,
  })

  const openCall = createOpenCall({
    panes,
    openTab,
    takenOver: takenOverOnSession,
    perform,
    settle: resultOf,
    startOf,
    awaitTarget,
  })

  const signInCall = signInsOf({ takenOver: takenOverOnSession })

  const execute = async (request, { signal, onStarted = () => undefined } = {}) => {
    if (typeof request !== 'object' || request === null) return failureOf('Invalid browser request')
    const { sessionId, callId } = request
    if (typeof sessionId !== 'string' || sessionId === '')
      return failureOf('Invalid browser request')
    if (typeof callId !== 'string' || callId === '') return failureOf('Invalid browser request')
    const input = request.input
    const problem = inputProblemOf(input)
    if (problem !== undefined) return failureOf(problem)
    if (answered.has(callId)) return failureOf('That browser call was already answered')
    answered.remember(callId)
    if (input.action === 'tabs') return tabsOf(sessionId)
    if (activeOf.has(sessionId)) return failureOf('Another browser action is running')
    const call = {
      id: undefined,
      callId,
      popups: [],
      files: request.files,
      controller: new AbortController(),
      reason: undefined,
    }
    const combined =
      signal === undefined
        ? call.controller.signal
        : AbortSignal.any([signal, call.controller.signal])
    call.signal = combined
    activeOf.set(sessionId, call)
    let result
    try {
      result =
        input.action === 'open'
          ? await openCall({ sessionId, input, call, onStarted })
          : input.action === 'batch'
            ? await batchCall({ request, input, call, onStarted })
            : SIGN_IN_ACTIONS.has(input.action)
              ? await signInCall({ request, signal: call.signal })
              : await actCall({ request, input, call, onStarted })
    } finally {
      if (activeOf.get(sessionId) === call) activeOf.delete(sessionId)
      if (call.id !== undefined) emit({ id: call.id, kind: 'end', human: false, callId })
      if (call.activeId !== undefined && call.activeId !== call.id)
        emit({ id: call.activeId, kind: 'end', human: false, callId })
    }
    return withPopupNote(outboundOf(result), call.popups)
  }

  const control = (request) => {
    const id = typeof request?.id === 'string' ? request.id : undefined
    if (id === undefined || !panes.has(id)) return null
    if (typeof request.human !== 'boolean') return { human: humanId !== undefined }
    if (request.human !== true) {
      if (humanId === undefined) return { human: false }
      const held = humanId
      humanId = undefined
      emit({ id: held, kind: 'control', human: false })
      if (id !== held) emit({ id, kind: 'control', human: false })
      return { human: false }
    }
    if (humanId !== id) {
      cancelPane(id, 'Browser control was taken over')
      humanId = id
      emit({ id, kind: 'control', human: true })
    }
    return { human: true }
  }

  const key = ({ input, paneId }) => {
    if (input?.type !== 'keyDown' || input.key !== 'Escape') return false
    if (paneId === undefined || callOnPane(paneId) === undefined) return false
    if (humanId === paneId) return false
    cancelPane(paneId, 'Browser control was taken over')
    humanId = paneId
    emit({ id: paneId, kind: 'control', human: true })
    return true
  }

  const paneEvent = (event) => {
    const id = typeof event?.id === 'string' ? event.id : undefined
    if (id === undefined) return
    checkWaiters()
    if (event.kind === 'popup') {
      const call = callOnPane(event.openerId)
      if (call === undefined) return
      const tabId = tabIdOf(id)
      if (tabId !== undefined && !call.popups.includes(tabId)) call.popups.push(tabId)
      return
    }
    if (event.kind !== 'closed' && event.kind !== 'discarded') return
    releaseHuman(id)
    if (callOnPane(id)?.closing === true) return
    cancelPane(id, 'The browser tab closed')
  }

  const presented = (id) => {
    checkWaiters()
    const previous = shownId
    shownId = id
    if (previous === undefined || previous === id) return
    emit({ id: previous, kind: 'hide', human: false })
  }

  const close = () => {
    for (const call of activeOf.values()) stopCall(call, 'The Atlas window closed')
    humanId = undefined
  }

  return { execute, control, key, paneEvent, presented, close }
}

export { inputProblemOf }
