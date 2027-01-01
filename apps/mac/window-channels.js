import { createFocusHandler, FOCUS_WINDOW_CHANNEL } from './notification-clicks.js'

const FULLSCREEN_STATE = 'atlas-desktop:fullscreen'
const FULLSCREEN_QUERY = 'atlas-desktop:is-fullscreen'

export function bindWindowChannels({ app, ipcMain, windowOf }) {
  ipcMain.on(FULLSCREEN_QUERY, (event) => {
    event.returnValue = windowOf(event.sender)?.isFullScreen() ?? false
  })
  ipcMain.on(
    FOCUS_WINDOW_CHANNEL,
    createFocusHandler({ app, windowOf: (contents) => windowOf(contents) ?? null }),
  )
}

export function reportFullscreen(win) {
  win.on('enter-full-screen', () => win.webContents.send(FULLSCREEN_STATE, true))
  win.on('leave-full-screen', () => win.webContents.send(FULLSCREEN_STATE, false))
}
