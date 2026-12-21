const PROGRESS_INTERVAL_MS = 500

const ACTIVE_STATES = new Set(['progressing', 'paused'])

const lists = new WeakMap()

export const downloadsOf = (session) => {
  if (session === undefined || session === null) return []
  const list = lists.get(session)
  return list === undefined ? [] : list()
}

const KNOWN_STATES = new Set(['progressing', 'paused', 'completed', 'cancelled', 'interrupted'])

const failureOf = (message) => ({ ok: false, message })

const stateOf = (item) => {
  const state = item.getState()
  return state === 'progressing' && item.isPaused() === true ? 'paused' : state
}

const canResumeOf = (record) =>
  record.item !== undefined && (record.state === 'paused' || record.item.canResume?.() === true)

const savePathOf = (item) => {
  const path = item.getSavePath()
  return typeof path === 'string' && path !== '' ? path : undefined
}

const startedAtOf = (item) => {
  const seconds = item.getStartTime()
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : Date.now()
}

const countOf = (value) => (Number.isFinite(value) ? value : 0)

const rehydrated = (entry) => {
  if (typeof entry?.id !== 'string' || entry.id === '') return undefined
  const state = KNOWN_STATES.has(entry.state) ? entry.state : 'interrupted'
  return {
    id: entry.id,
    name: typeof entry.name === 'string' ? entry.name : '',
    state: ACTIVE_STATES.has(state) ? 'interrupted' : state,
    received: countOf(entry.received),
    total: countOf(entry.total),
    startedAt: countOf(entry.startedAt),
    path: typeof entry.path === 'string' && entry.path !== '' ? entry.path : undefined,
    canResume: false,
  }
}

const described = ({ id, name, state, received, total, startedAt, path, canResume }) => ({
  id,
  name,
  state,
  received,
  total,
  startedAt,
  path,
  canResume,
})

export function createBrowserDownloads({
  session,
  initial = [],
  changed = () => undefined,
  reveal,
  progressIntervalMs = PROGRESS_INTERVAL_MS,
}) {
  const records = []
  let notifiedAt = Number.NEGATIVE_INFINITY
  let trailing

  for (const entry of initial) {
    const record = rehydrated(entry)
    if (record !== undefined) records.push(record)
  }

  const notify = () => {
    notifiedAt = Date.now()
    if (trailing !== undefined) {
      clearTimeout(trailing)
      trailing = undefined
    }
    changed()
  }

  const notifyProgress = () => {
    if (trailing !== undefined) return
    const wait = progressIntervalMs - (Date.now() - notifiedAt)
    if (wait <= 0) {
      notify()
      return
    }
    trailing = setTimeout(() => {
      trailing = undefined
      notify()
    }, wait)
  }

  const refresh = (record) => {
    record.received = record.item.getReceivedBytes()
    record.total = record.item.getTotalBytes()
    record.state = stateOf(record.item)
    record.path = savePathOf(record.item) ?? record.path
    record.canResume = canResumeOf(record)
  }

  const adopt = (item) => {
    const record = {
      id: crypto.randomUUID(),
      name: item.getFilename(),
      state: stateOf(item),
      received: item.getReceivedBytes(),
      total: item.getTotalBytes(),
      startedAt: startedAtOf(item),
      path: savePathOf(item),
      canResume: false,
      item,
    }
    records.unshift(record)
    item.on('updated', () => {
      refresh(record)
      notifyProgress()
    })
    item.once('done', (_event, state) => {
      refresh(record)
      record.state = state
      record.item = undefined
      record.canResume = false
      notify()
    })
    return record
  }

  session.on('will-download', (_event, item) => {
    adopt(item)
    notify()
  })

  const list = () => records.map(described)

  lists.set(session, list)

  const pause = (record) => {
    if (record.item === undefined || record.state !== 'progressing') {
      return failureOf('That download cannot be paused')
    }
    record.item.pause()
    refresh(record)
    notify()
    return { ok: true }
  }

  const resume = (record) => {
    if (record.canResume !== true) {
      return failureOf('That download cannot be resumed')
    }
    record.item.resume()
    refresh(record)
    notify()
    return { ok: true }
  }

  const cancel = (record) => {
    if (record.item === undefined) {
      return failureOf('That download has already ended')
    }
    record.item.cancel()
    if (record.item === undefined) return { ok: true }
    refresh(record)
    notify()
    return { ok: true }
  }

  const showInFolder = (record) => {
    if (record.path === undefined || reveal === undefined) {
      return failureOf('That download has no file to show')
    }
    reveal(record.path)
    return { ok: true }
  }

  const remove = (record) => {
    if (record.item !== undefined) return failureOf('Cancel that download before removing it')
    records.splice(records.indexOf(record), 1)
    notify()
    return { ok: true }
  }

  const action = ({ id, action: name } = {}) => {
    const record = records.find((entry) => entry.id === id)
    if (record === undefined) return failureOf('That download is no longer in the list')
    switch (name) {
      case 'pause':
        return pause(record)
      case 'resume':
        return resume(record)
      case 'cancel':
        return cancel(record)
      case 'reveal':
        return showInFolder(record)
      case 'remove':
        return remove(record)
      default:
        return failureOf('That download action is not supported')
    }
  }

  return { list, action }
}
