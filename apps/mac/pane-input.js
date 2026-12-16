import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(import.meta.url)

export function routePaneInput({ win, regions }) {
  if (process.platform !== 'darwin' || win.isDestroyed()) return
  const { app } = require('electron')
  const directory = app.isPackaged ? process.resourcesPath : join(import.meta.dirname, 'build')
  const route = require(join(directory, 'pane-input.node'))
  const rectangles = regions?.flatMap(({ x, y, width, height }) => [x, y, width, height])
  route(win.getNativeWindowHandle(), rectangles ? new Float64Array(rectangles) : null)
}
