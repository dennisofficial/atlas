const ZOOM_STEP = 0.5
const ZOOM_MIN = -7
const ZOOM_MAX = 9

export const applyZoom = ({ webContents, direction }) => {
  if (direction === 'reset') {
    webContents.setZoomLevel?.(0)
    return
  }
  const current = webContents.getZoomLevel?.() ?? 0
  const next = current + (direction === 'in' ? ZOOM_STEP : -ZOOM_STEP)
  webContents.setZoomLevel?.(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next)))
}

export const findInto = ({ entry, text, forward, next }) => {
  const requestId = entry.pane.view.webContents.findInPage?.(text, { forward, findNext: next })
  entry.findText = text
  entry.findRequestId = requestId
}

export const stopFindInto = ({ entry }) => {
  entry.pane.view.webContents.stopFindInPage?.('clearSelection')
  entry.findRequestId = undefined
}
