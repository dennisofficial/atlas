const ERR_ABORTED = -3

export function watchPane({ entry, publish, onNavigate, onTitle, forget, openHandler }) {
  const { id } = entry
  const { webContents } = entry.pane.view
  const followed = (url) => {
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
  webContents.on('did-navigate', (_event, url) => followed(url))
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
  webContents.on('destroyed', () => forget(entry))
  webContents.setWindowOpenHandler(openHandler)
}
