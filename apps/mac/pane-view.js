import { emulatePane } from './pane-emulation.js'

const SQUARE_CORNER = 1

// Electron clips a layered View with a border radius of 0 to an empty SkPath, which hides the page,
// so a square pane keeps a 1px rounded layer whose corners sit outside the cover:
// https://github.com/electron/electron/blob/v45.2.3/shell/browser/api/electron_api_view.cc
function squareBoundsOf(rect) {
  return {
    cover: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    clip: {
      x: -SQUARE_CORNER,
      y: -SQUARE_CORNER,
      width: rect.width + SQUARE_CORNER * 2,
      height: rect.height + SQUARE_CORNER * 2,
    },
    content: { x: SQUARE_CORNER, y: SQUARE_CORNER, width: rect.width, height: rect.height },
    radius: SQUARE_CORNER,
  }
}

export function paneBoundsOf({ rect, radius }) {
  const clip = typeof radius === 'number' && Number.isFinite(radius) ? Math.round(radius) : 0
  if (clip <= 0) return squareBoundsOf(rect)
  return {
    cover: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    clip: { x: 0, y: -clip, width: rect.width, height: rect.height + clip },
    content: { x: 0, y: clip, width: rect.width, height: rect.height },
    radius: clip,
  }
}

export function placePane({ pane, rect, radius }) {
  const bounds = paneBoundsOf({ rect, radius })
  placements.set(pane, generationOf(pane) + 1)
  pane.cover.setBounds(bounds.cover)
  pane.clip.setBounds(bounds.clip)
  // setBackgroundBlur(0) creates the compositor layer required to mask child surfaces: https://github.com/electron/electron/blob/v45.2.3/shell/browser/api/electron_api_view.cc
  pane.clip.setBackgroundBlur(0)
  pane.clip.setBorderRadius(bounds.radius)
  pane.view.setBounds(bounds.content)
}

export function placeShownPane({ pane, command }) {
  placePane({ pane, rect: command.rect, radius: command.radius })
  const { webContents } = pane.view
  if (webContents.isDestroyed()) return
  emulatePane({ webContents, rect: command.rect, viewport: command.viewport })
}

export function showPane({ pane, visible }) {
  pane.cover.setVisible(visible)
}

const WARM_PIXEL = 1

const placements = new WeakMap()

const generationOf = (pane) => placements.get(pane) ?? 0

const WARM_FRAME =
  'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(1))))'

const WARM_TIMEOUT_MS = 500

const withinOf = (promise, ms) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(resolve, ms))])

export async function warmPane({ pane, rect }) {
  placePane({ pane, rect: { x: 0, y: 0, width: WARM_PIXEL, height: WARM_PIXEL }, radius: 0 })
  showPane({ pane, visible: true })
  const generation = generationOf(pane)
  try {
    await withinOf(pane.view.webContents.executeJavaScript(WARM_FRAME, true), WARM_TIMEOUT_MS)
  } catch {}
  if (generationOf(pane) !== generation) return
  placePane({ pane, rect, radius: 0 })
}
