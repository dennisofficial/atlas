const ACTIONS = new Set([
  'snapshot',
  'inspect',
  'screenshot',
  'navigate',
  'click',
  'hover',
  'fill',
  'type',
  'select',
  'press',
  'scroll',
])

const httpUrlOf = (value) => {
  if (typeof value !== 'string') return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined
  } catch {
    return undefined
  }
}

const inputProblemOf = (input) => {
  if (typeof input !== 'object' || input === null) return 'The browser input is missing'
  const { action } = input
  if (action === 'tabs') return undefined
  if (typeof action !== 'string' || !ACTIONS.has(action))
    return 'That browser action is not supported'
  if (typeof input.tabId !== 'string' || input.tabId === '') return 'Choose a browser tab first'
  if (action === 'navigate' && httpUrlOf(input.url) === undefined) {
    return 'Atlas can only open an http or https page'
  }
  return undefined
}

const pageUrlOf = (webContents) => {
  try {
    return new URL(webContents.getURL())
  } catch {
    return undefined
  }
}

const hostOf = (webContents) => pageUrlOf(webContents)?.hostname ?? ''

const failureOf = (message) => ({ ok: false, message })

const ANSWERED_LIMIT = 256

export function createBrowserControl({ panes, run, send = () => undefined }) {
  let active
  let humanId
  let shownId
  let visible = true
  const answered = new Set()

  const emit = (activity) => {
    try {
      send(activity)
    } catch {
      return
    }
  }

  const cancel = (reason) => {
    if (active === undefined) return
    active.reason ??= reason
    active.controller.abort()
  }

  const releaseHuman = (id) => {
    if (humanId !== id) return
    humanId = undefined
    emit({ id, kind: 'control', human: false })
  }

  const tabsOf = (sessionId) => {
    const tabs = panes.tabsOf(sessionId)
    if (tabs.length === 0) return failureOf('No browser tab is open for this session')
    const described = tabs.map((tab) => {
      const name = tab.host === '' ? 'a page' : tab.host
      const marks = []
      if (tab.presented) marks.push('on screen')
      if (tab.id === humanId || tab.id === active?.id) marks.push('controlled')
      const label = `${tab.tabId ?? 'tab'} ${name}`
      return marks.length === 0 ? label : `${label} (${marks.join(', ')})`
    })
    const shown = tabs.find((tab) => tab.presented)
    return {
      ok: true,
      message: `Open tabs: ${described.join('; ')}`,
      ...(shown === undefined ? {} : { tabId: shown.tabId, host: shown.host }),
    }
  }

  const targetOf = (request, input) => {
    const target = panes.targetOf({ sessionId: request.sessionId, tabId: input.tabId })
    if (target === undefined) return { message: 'That browser tab is not open' }
    if (!target.current) return { message: 'That browser tab is no longer open' }
    if (!target.presented) return { message: 'That browser tab is not the one on screen' }
    const page = pageUrlOf(target.entry.pane.view.webContents)
    if (page === undefined || (page.protocol !== 'https:' && page.protocol !== 'http:')) {
      return { message: 'Atlas only controls http and https pages' }
    }
    return { entry: target.entry }
  }

  const settle = (call, outcome, { tabId, host }) => {
    if (call.signal.aborted) {
      return failureOf(call.reason ?? 'The browser action was cancelled')
    }
    if (typeof outcome !== 'object' || outcome === null) {
      return failureOf('The browser action failed')
    }
    const message = typeof outcome.message === 'string' ? outcome.message : ''
    if (outcome.ok !== true)
      return failureOf(message === '' ? 'The browser action failed' : message)
    return {
      ok: true,
      message,
      tabId,
      host,
      ...(typeof outcome.jpeg === 'string' && outcome.jpeg !== '' ? { jpeg: outcome.jpeg } : {}),
    }
  }

  const remember = (callId) => {
    answered.add(callId)
    if (answered.size <= ANSWERED_LIMIT) return
    answered.delete(answered.values().next().value)
  }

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
    remember(callId)
    if (input.action === 'tabs') return tabsOf(sessionId)
    if (!visible) return failureOf('The Atlas window is not visible')
    if (humanId !== undefined) return failureOf('Browser control is taken over on this Mac')
    if (active !== undefined) return failureOf('Another browser action is running')
    const target = targetOf(request, input)
    if (target.entry === undefined) return failureOf(target.message)

    const { webContents } = target.entry.pane.view
    const id = target.entry.id
    const host = hostOf(webContents)
    const call = { id, callId, controller: new AbortController(), reason: undefined }
    const combined =
      signal === undefined
        ? call.controller.signal
        : AbortSignal.any([signal, call.controller.signal])
    call.signal = combined
    try {
      onStarted({ tabId: input.tabId, host })
    } catch {
      return failureOf('The browser action was cancelled')
    }
    active = call
    emit({ id, kind: 'start', human: false, callId })
    const onPointer = ({ phase, x, y }) => {
      if (combined.aborted) return
      const zoom = webContents.getZoomFactor?.() ?? 1
      emit({
        id,
        kind: phase === 'click' ? 'click' : 'move',
        x: x * zoom,
        y: y * zoom,
        human: false,
        callId,
      })
    }
    let result
    try {
      let outcome
      try {
        outcome = await run({ webContents, input, signal: combined, onPointer })
      } catch {
        outcome = undefined
      }
      result = settle(call, outcome, { tabId: input.tabId, host: hostOf(webContents) || host })
    } finally {
      if (active === call) active = undefined
      emit({ id, kind: 'end', human: false, callId })
    }
    return result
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
      cancel('Browser control was taken over')
      humanId = id
      emit({ id, kind: 'control', human: true })
    }
    return { human: true }
  }

  const key = ({ input, paneId }) => {
    if (input?.type !== 'keyDown' || input.key !== 'Escape') return false
    if (paneId === undefined || active?.id !== paneId) return false
    if (humanId === paneId) return false
    cancel('Browser control was taken over')
    humanId = paneId
    emit({ id: paneId, kind: 'control', human: true })
    return true
  }

  const paneEvent = (event) => {
    const id = typeof event?.id === 'string' ? event.id : undefined
    if (id === undefined) return
    if (event.kind !== 'closed' && event.kind !== 'discarded') return
    releaseHuman(id)
    if (active?.id === id) cancel('The browser tab closed')
  }

  const presented = (id) => {
    const previous = shownId
    shownId = id
    if (previous === undefined || previous === id) return
    if (active?.id === previous) cancel('That browser tab is not the one on screen')
    emit({ id: previous, kind: 'hide', human: false })
  }

  const setVisible = (next) => {
    visible = next === true
    if (!visible) cancel('The Atlas window is not visible')
  }

  const close = () => {
    cancel('The Atlas window closed')
    humanId = undefined
  }

  return { execute, control, key, paneEvent, presented, setVisible, close }
}

export { inputProblemOf }
