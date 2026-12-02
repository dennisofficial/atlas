import { createMenuTemplate } from './app-menu.js'
import { trustedWindowOf } from './pane-sender.js'
import { createQuitGate } from './quit-gate.js'
import { shouldSuppressShortcut, supplementalShortcutOf } from './shortcuts.js'

export const SHORTCUT = 'atlas-desktop:shortcut'
export const CONTROLS_READY = 'atlas-desktop:controls-ready'
export const QUIT_ANSWER = 'atlas-desktop:quit-answer'
export const FOCUS_HOST = 'atlas-desktop:focus-host'

export function createDesktopControls({
  app,
  ipcMain,
  Menu,
  windowNow,
  windowOf,
  platform = process.platform,
  reveal = () => undefined,
  cleanup = () => undefined,
  signals,
}) {
  const layersOf = new Map()

  const currentWindow = () => {
    const win = windowNow()
    return win !== undefined && win !== null && win.isDestroyed?.() !== true ? win : undefined
  }

  const gate = createQuitGate({ app, currentWindow, reveal, cleanup })

  const sendShortcut = ({ win, intent, paneId }) => {
    if (win === undefined || win === null || win.isDestroyed?.() === true) return false
    const payload =
      paneId === undefined ? { action: intent.action } : { action: intent.action, paneId }
    if (intent.index !== undefined) payload.index = intent.index
    win.webContents?.send?.(SHORTCUT, payload)
    return true
  }

  const dispatch = (intent) => {
    const win = currentWindow()
    return sendShortcut({ win, intent, paneId: layersOf.get(win)?.focusedPaneId?.() })
  }

  const handleInput = ({ win, event, input, paneId, contents }) => {
    if (!layersOf.has(win)) return false
    if (shouldSuppressShortcut({ input, platform })) {
      event?.preventDefault?.()
      return true
    }
    const action = supplementalShortcutOf({ input, platform })
    if (action === undefined) return false
    if (action === 'stop' && (paneId === undefined || contents?.isLoading?.() !== true))
      return false
    sendShortcut({ win, intent: { action }, paneId })
    event?.preventDefault?.()
    return true
  }

  let terminating = false

  const handleTermination = () => {
    if (terminating) return
    terminating = true
    gate.allowQuit()
    app.quit()
  }

  const bindTermination = () => {
    if (signals === undefined) return
    signals.on('SIGTERM', handleTermination)
    signals.on('SIGINT', handleTermination)
  }

  const start = () => {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate(createMenuTemplate({ dispatch, quit: gate.request })),
    )
    ipcMain.on(CONTROLS_READY, (event) => {
      const win = trustedWindowOf({ sender: event.sender, windowOf })
      if (win !== undefined) gate.replay(win)
    })
    ipcMain.handle(QUIT_ANSWER, (event, request) => {
      const win = trustedWindowOf({ sender: event.sender, windowOf })
      if (win === undefined) return false
      return gate.answer({
        requestId: request?.requestId,
        approved: request?.approved === true,
        sender: event.sender,
        win,
      })
    })
    ipcMain.handle(FOCUS_HOST, (event) => {
      const win = trustedWindowOf({ sender: event.sender, windowOf })
      if (win === undefined || win.isDestroyed()) return false
      win.webContents.focus()
      return true
    })
    app.on('before-quit', (event) => gate.beforeQuit(event))
    bindTermination()
  }

  return {
    start,
    attachWindow: ({ win, layers }) => {
      layersOf.set(win, layers)
      win.on('close', (event) => gate.closeWindow({ event, win }))
    },
    detachWindow: (win) => {
      layersOf.delete(win)
    },
    handleInput,
    allowQuit: () => gate.allowQuit(),
  }
}
