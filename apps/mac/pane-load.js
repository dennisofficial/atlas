import { restoreInto } from './pane-history.js'

export function errorMessageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

export function loadInto({ entry, url, publish, isCurrent = () => true }) {
  entry.requested = url
  entry.error = null
  entry.crashed = false
  entry.loading = true
  publish(entry)
  entry.pane.view.webContents.loadURL(url).catch((error) => {
    console.error(`[pane] ${url} did not load`, error)
    if (!isCurrent()) return
    entry.error = errorMessageOf(error)
    entry.loading = false
    publish(entry)
  })
}

export function retryInto({ entry, publish, isCurrent }) {
  entry.crashed = false
  const { webContents } = entry.pane.view
  if (typeof entry.requested === 'string' && entry.requested !== webContents.getURL()) {
    loadInto({ entry, url: entry.requested, publish, isCurrent })
    return
  }
  entry.error = null
  entry.loading = true
  publish(entry)
  webContents.reload()
}

export function restoreEntry({ entry, history, publish, isCurrent }) {
  const failed = (error) => {
    if (!isCurrent()) return
    entry.error = errorMessageOf(error)
    entry.loading = false
    publish(entry)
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
