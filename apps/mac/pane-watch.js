import { dropForeignFavicon, loadFavicon, stopFavicon } from './pane-favicon.js'
import { commitAttempt } from './pane-load.js'

const ERR_ABORTED = -3

export function watchPane({
  entry,
  publish,
  onNavigate,
  onTitle,
  forget,
  openHandler,
  emit = () => undefined,
}) {
  const { id } = entry
  const { webContents } = entry.pane.view
  const followed = (url) => {
    entry.findRequestId = undefined
    entry.requested = url
    onNavigate({ id, url })
    publish(entry)
  }
  const failed = ({ errorCode, errorDescription, failedUrl, isMainFrame }) => {
    if (!isMainFrame || errorCode === ERR_ABORTED) return
    console.error(`[pane] ${failedUrl} answered ${errorCode} ${errorDescription}`)
    const visible = webContents.getURL()
    const attempted = typeof failedUrl === 'string' && failedUrl !== '' ? failedUrl : visible
    if (attempted !== '') entry.requested = attempted
    entry.error = `${errorDescription} ${attempted}`.trim()
    entry.loading = false
    if (visible !== '') onNavigate({ id, url: visible })
    publish(entry)
  }
  webContents.on('did-start-loading', () => {
    entry.loading = true
    publish(entry)
  })
  webContents.on('did-stop-loading', () => {
    entry.loading = false
    publish(entry)
  })
  webContents.on('did-navigate', (_event, url) => {
    commitAttempt(entry)
    dropForeignFavicon({ entry, url })
    followed(url)
  })
  webContents.on('page-favicon-updated', (_event, urls) => loadFavicon({ entry, urls, publish }))
  webContents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (!isMainFrame) return
    entry.loading = false
    followed(url)
  })
  webContents.on('did-fail-load', (_event, errorCode, errorDescription, failedUrl, isMainFrame) => {
    failed({ errorCode, errorDescription, failedUrl, isMainFrame })
  })
  webContents.on('page-title-updated', (_event, title) => {
    entry.title = title
    onTitle({ id, title })
    publish(entry)
  })
  webContents.on('render-process-gone', () => {
    entry.crashed = true
    entry.loading = false
    publish(entry)
  })
  webContents.on('found-in-page', (_event, result) => {
    if (entry.findRequestId === undefined || result?.requestId !== entry.findRequestId) return
    emit({
      kind: 'find-result',
      id,
      text: entry.findText,
      activeMatchOrdinal:
        Number.isInteger(result.activeMatchOrdinal) && result.activeMatchOrdinal >= 0
          ? result.activeMatchOrdinal
          : 0,
      matches: Number.isInteger(result.matches) && result.matches >= 0 ? result.matches : 0,
      finalUpdate: result.finalUpdate === true,
    })
  })
  webContents.on('destroyed', () => {
    stopFavicon(entry)
    forget(entry)
  })
  webContents.setWindowOpenHandler(openHandler)
}
