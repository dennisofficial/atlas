export const CONSOLE_LIMIT = 200

export const NETWORK_LIMIT = 300

export const STALE_REQUEST_MS = 5_000

export const ALERT_LIMIT = 10

export const TRACKED_NETWORK_TYPES = new Set(['document', 'xhr', 'fetch', 'script'])

const ALERT_CAP = 240

export const EEventKind = Object.freeze({
  Console: 'console',
  Exception: 'exception',
  Log: 'log',
})

const logs = new WeakMap()

const argTextOf = (arg) => {
  if (arg === null || typeof arg !== 'object') return String(arg)
  if (typeof arg.value === 'string') return arg.value
  if (typeof arg.unserializableValue === 'string') return arg.unserializableValue
  if (typeof arg.description === 'string') return arg.description
  if (arg.value !== undefined) return JSON.stringify(arg.value)
  return ''
}

const textOfArgs = (args) => (Array.isArray(args) ? args.map(argTextOf).join(' ') : '')

const capOf = ({ text, limit }) => (text.length > limit ? text.slice(0, limit) : text)

const entryOf = ({ log, kind, level, text, url, lineNumber, sessionId }) => {
  log.seq += 1
  return {
    seq: log.seq,
    at: Date.now(),
    kind,
    level,
    text: capOf({ text: String(text ?? ''), limit: 2000 }),
    url: typeof url === 'string' ? url : '',
    line: Number.isFinite(Number(lineNumber)) ? Number(lineNumber) : 0,
    sessionId,
  }
}

const keep = ({ list, limit, entry }) => {
  list.push(entry)
  while (list.length > limit) list.shift()
}

const noteConsole = ({ log, params, sessionId }) => {
  const entry = entryOf({
    log,
    kind: EEventKind.Console,
    level: typeof params?.type === 'string' ? params.type : 'log',
    text: textOfArgs(params?.args),
    url: params?.stackTrace?.callFrames?.[0]?.url,
    lineNumber: params?.stackTrace?.callFrames?.[0]?.lineNumber,
    sessionId,
  })
  keep({ list: log.console, limit: CONSOLE_LIMIT, entry })
}

const noteException = ({ log, params, sessionId }) => {
  const details = params?.exceptionDetails
  const text =
    details?.exception?.description ??
    details?.exception?.value ??
    details?.text ??
    'An exception was thrown'
  const entry = entryOf({
    log,
    kind: EEventKind.Exception,
    level: 'error',
    text,
    url: details?.url,
    lineNumber: details?.lineNumber,
    sessionId,
  })
  keep({ list: log.console, limit: CONSOLE_LIMIT, entry })
}

const noteLog = ({ log, params, sessionId }) => {
  const entry = entryOf({
    log,
    kind: EEventKind.Log,
    level: typeof params?.entry?.level === 'string' ? params.entry.level : 'info',
    text: params?.entry?.text,
    url: params?.entry?.url,
    lineNumber: params?.entry?.lineNumber,
    sessionId,
  })
  keep({ list: log.console, limit: CONSOLE_LIMIT, entry })
}

const networkOf = ({ log, requestId, create }) => {
  const known = log.requests.get(requestId)
  if (known !== undefined) return known
  if (create !== true) return undefined
  const entry = {
    seq: log.seq,
    at: Date.now(),
    requestId,
    method: '',
    url: '',
    type: '',
    status: 0,
    failure: '',
    startTime: 0,
    endTime: 0,
    sessionId: undefined,
  }
  log.requests.set(requestId, entry)
  log.network.push(entry)
  while (log.network.length > NETWORK_LIMIT) {
    const dropped = log.network.shift()
    log.requests.delete(dropped.requestId)
    log.inflight.delete(dropped.requestId)
  }
  return entry
}

const noteRequest = ({ log, params, sessionId }) => {
  log.seq += 1
  const entry = networkOf({ log, requestId: params?.requestId, create: true })
  entry.seq = log.seq
  entry.at = Date.now()
  entry.method = typeof params?.request?.method === 'string' ? params.request.method : ''
  entry.url = typeof params?.request?.url === 'string' ? params.request.url : ''
  entry.type = typeof params?.type === 'string' ? params.type : ''
  entry.startTime = Date.now()
  entry.sessionId = sessionId
  trackRequest({ log, entry })
}

const trackRequest = ({ log, entry }) => {
  const type = entry.type.toLowerCase()
  if (!TRACKED_NETWORK_TYPES.has(type)) return
  log.lastNetworkAt = Date.now()
  log.inflight.set(entry.requestId, {
    url: entry.url,
    type,
    startedAt: Date.now(),
    sessionId: entry.sessionId,
  })
}

const untrackSession = ({ log, sessionId }) => {
  if (typeof sessionId !== 'string' || sessionId === '') return
  for (const [requestId, request] of log.inflight)
    if (request.sessionId === sessionId) log.inflight.delete(requestId)
}

const untrackRequest = ({ log, requestId }) => {
  if (log.inflight.delete(requestId)) log.lastNetworkAt = Date.now()
}

const noteResponse = ({ log, params }) => {
  const entry = networkOf({ log, requestId: params?.requestId, create: false })
  const status = Number(params?.response?.status)
  if (entry !== undefined && Number.isFinite(status)) entry.status = status
}

const noteFinished = ({ log, params }) => {
  const entry = networkOf({ log, requestId: params?.requestId, create: false })
  if (entry !== undefined) entry.endTime = Date.now()
  untrackRequest({ log, requestId: params?.requestId })
}

const noteFailed = ({ log, params }) => {
  const entry = networkOf({ log, requestId: params?.requestId, create: false })
  untrackRequest({ log, requestId: params?.requestId })
  if (entry === undefined) return
  entry.endTime = Date.now()
  entry.failure =
    typeof params?.errorText === 'string' && params.errorText !== ''
      ? params.errorText
      : 'The request failed'
}

const noteMessage = ({ log, method, params, sessionId }) => {
  if (method === 'Runtime.consoleAPICalled') return noteConsole({ log, params, sessionId })
  if (method === 'Runtime.exceptionThrown') return noteException({ log, params, sessionId })
  if (method === 'Log.entryAdded') return noteLog({ log, params, sessionId })
  if (method === 'Network.requestWillBeSent') return noteRequest({ log, params, sessionId })
  if (method === 'Network.responseReceived') return noteResponse({ log, params })
  if (method === 'Network.loadingFinished') return noteFinished({ log, params })
  if (method === 'Network.loadingFailed') return noteFailed({ log, params })
  if (method === 'Target.detachedFromTarget')
    return untrackSession({ log, sessionId: params?.sessionId })
}

const noteDialog = ({ log, method, params, sessionId }) => {
  if (method === 'Page.javascriptDialogOpening') {
    const type = typeof params?.type === 'string' ? params.type : 'alert'
    const message = typeof params?.message === 'string' ? params.message : ''
    if (type === 'alert') {
      log.alerts.push(message.length > ALERT_CAP ? `${message.slice(0, ALERT_CAP)}…` : message)
      while (log.alerts.length > ALERT_LIMIT) log.alerts.shift()
      return
    }
    log.dialog = {
      open: true,
      type,
      message,
      defaultPrompt: typeof params?.defaultPrompt === 'string' ? params.defaultPrompt : '',
      at: Date.now(),
      sessionId,
    }
    return
  }
  if (method === 'Page.javascriptDialogClosed') log.dialog = null
}

const holdingOf = (log) => {
  const now = Date.now()
  return [...log.inflight.values()].filter((entry) => now - entry.startedAt < STALE_REQUEST_MS)
}

const logOf = (webContents) => {
  const known = logs.get(webContents)
  if (known !== undefined) return known
  const log = {
    seq: 0,
    console: [],
    network: [],
    requests: new Map(),
    inflight: new Map(),
    lastNetworkAt: 0,
    dialog: null,
    alerts: [],
    subscribers: new Set(),
  }
  logs.set(webContents, log)
  return log
}

export const noteCdpEvent = ({ webContents, method, params, sessionId }) => {
  if (webContents === undefined || webContents === null) return
  const log = logOf(webContents)
  noteMessage({ log, method, params, sessionId })
  noteDialog({ log, method, params, sessionId })
  for (const handler of log.subscribers) {
    try {
      handler({ method, params, sessionId })
    } catch {}
  }
}

export const eventLogOf = ({ webContents }) => {
  const log = logOf(webContents)
  return {
    mark: () => log.seq,
    consoleSince: (marker = 0) => log.console.filter((entry) => entry.seq > marker),
    networkSince: (marker = 0) => log.network.filter((entry) => entry.seq > marker),
    inflight: () => holdingOf(log),
    lastNetworkAt: () => log.lastNetworkAt,
    dialog: () => (log.dialog === null ? null : { ...log.dialog }),
    alerts: () => [...log.alerts],
    takeAlerts: () => {
      const taken = [...log.alerts]
      log.alerts.length = 0
      return taken
    },
    clearDialog: () => {
      log.dialog = null
    },
    clearConsole: () => {
      log.console.length = 0
    },
    clearNetwork: () => {
      log.network.length = 0
      log.requests.clear()
      log.inflight.clear()
      log.lastNetworkAt = 0
    },
    subscribe: (handler) => {
      log.subscribers.add(handler)
      return () => log.subscribers.delete(handler)
    },
  }
}
