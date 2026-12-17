const emulations = new WeakMap()
const watched = new WeakSet()

const wholeOf = (value) => Math.max(1, Math.round(value))

export function validViewport(viewport) {
  return (
    viewport === undefined ||
    (typeof viewport === 'object' &&
      viewport !== null &&
      [viewport.width, viewport.height].every(
        (value) => typeof value === 'number' && Number.isFinite(value) && value > 0,
      ))
  )
}

export function emulationOf({ rect, viewport }) {
  if (viewport === undefined || !(rect.width > 0)) return undefined
  const size = { width: wholeOf(viewport.width), height: wholeOf(viewport.height) }
  return {
    screenPosition: 'desktop',
    screenSize: size,
    viewPosition: { x: 0, y: 0 },
    deviceScaleFactor: 0,
    viewSize: size,
    scale: rect.width / size.width,
  }
}

const sameEmulation = ({ a, b }) =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.viewSize.width === b.viewSize.width &&
    a.viewSize.height === b.viewSize.height &&
    a.scale === b.scale)

// Chromium drops device emulation whenever a main frame commits a new document, a reload included,
// and did-frame-navigate is the earliest event that runs before the page's first script.
const watch = (webContents) => {
  if (watched.has(webContents)) return
  watched.add(webContents)
  webContents.on('did-frame-navigate', (_event, _url, _code, _status, isMainFrame) => {
    const held = emulations.get(webContents)
    if (isMainFrame !== true || held === undefined || webContents.isDestroyed()) return
    webContents.enableDeviceEmulation(held)
  })
}

export function emulatePane({ webContents, rect, viewport }) {
  const next = emulationOf({ rect, viewport })
  if (sameEmulation({ a: emulations.get(webContents), b: next })) return
  if (next === undefined) {
    emulations.delete(webContents)
    webContents.disableDeviceEmulation()
    return
  }
  emulations.set(webContents, next)
  watch(webContents)
  webContents.enableDeviceEmulation(next)
}

export function pageScaleOf(webContents) {
  const zoom = typeof webContents.getZoomFactor === 'function' ? webContents.getZoomFactor() : 1
  const factor = Number.isFinite(zoom) && zoom > 0 ? zoom : 1
  return factor * (emulations.get(webContents)?.scale ?? 1)
}
