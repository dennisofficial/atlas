import { restoreInto } from './pane-history.js'

const generations = new WeakMap()

export function errorMessageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function isCancellation(error) {
  if (error === null || error === undefined || typeof error !== 'object') return false
  if (error.code === 'ERR_ABORTED' || error.errno === -3) return true
  return error instanceof Error && error.message.includes('ERR_ABORTED')
}

function startAttempt(entry) {
  const generation = (generations.get(entry) ?? 0) + 1
  generations.set(entry, generation)
  return { entry, generation }
}

function isGenuineFailure({ attempt, error, isCurrent }) {
  if (isCancellation(error)) return false
  if (generations.get(attempt.entry) !== attempt.generation) return false
  return isCurrent()
}

function failEntry({ attempt, error, publish }) {
  attempt.entry.error = errorMessageOf(error)
  attempt.entry.loading = false
  publish(attempt.entry)
}

function committedUrlOf(webContents) {
  const navigationHistory = webContents.navigationHistory
  if (navigationHistory === undefined || navigationHistory === null) return undefined
  const active = navigationHistory.getAllEntries()?.[navigationHistory.getActiveIndex()]
  return typeof active?.url === 'string' && active.url !== '' ? active.url : undefined
}

export function loadInto({ entry, url, publish, isCurrent = () => true }) {
  const attempt = startAttempt(entry)
  entry.requested = url
  entry.error = null
  entry.crashed = false
  entry.loading = true
  publish(entry)
  entry.pane.view.webContents.loadURL(url).catch((error) => {
    if (!isGenuineFailure({ attempt, error, isCurrent })) return
    console.error(`[pane] ${url} did not load`, error)
    failEntry({ attempt, error, publish })
  })
}

export function stopInto({ entry, publish }) {
  const { webContents } = entry.pane.view
  startAttempt(entry)
  webContents.stop()
  const committed = committedUrlOf(webContents)
  if (committed !== undefined) entry.requested = committed
  entry.loading = false
  publish(entry)
}

export function retryInto({ entry, publish, isCurrent, ignoreCache = false }) {
  entry.crashed = false
  const { webContents } = entry.pane.view
  if (typeof entry.requested === 'string' && entry.requested !== webContents.getURL()) {
    loadInto({ entry, url: entry.requested, publish, isCurrent })
    return
  }
  startAttempt(entry)
  entry.error = null
  entry.loading = true
  publish(entry)
  if (ignoreCache) webContents.reloadIgnoringCache()
  else webContents.reload()
}

export function restoreEntry({ entry, history, publish, isCurrent }) {
  const attempt = startAttempt(entry)
  const failed = (error) => {
    if (!isGenuineFailure({ attempt, error, isCurrent })) return
    failEntry({ attempt, error, publish })
  }
  try {
    const pending = restoreInto({
      navigationHistory: entry.pane.view.webContents.navigationHistory,
      history,
    })
    if (pending === undefined || pending === null) return
    Promise.resolve(pending).catch(failed)
  } catch (error) {
    failed(error)
  }
}
