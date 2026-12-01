import { validCommand } from './pane-command.js'
import { createPaneView } from './pane-create.js'
import { createPaneRegistry } from './panes.js'
import { paneCommandOf, trustedWindowOf } from './pane-sender.js'

const PANE_EVENT = 'atlas-desktop:pane-event'
const PANE_NAVIGATED = 'atlas-desktop:pane-navigated'
const PANE_TITLED = 'atlas-desktop:pane-titled'

export const PANE_COMMAND = 'atlas-desktop:pane-command'
export const BROWSER_PROFILE_PARTITION = 'persist:spike'

const SECURE_WEB_PREFERENCES = {
  partition: BROWSER_PROFILE_PARTITION,
  contextIsolation: true,
  nodeIntegration: false,
  nodeIntegrationInSubFrames: false,
  sandbox: true,
  webSecurity: true,
  focusOnNavigation: false,
  preload: undefined,
}

export function paneWebPreferences({ options } = {}) {
  const wanted = options?.webPreferences
  if (wanted === undefined || wanted === null) return { ...SECURE_WEB_PREFERENCES }
  return { ...wanted, ...SECURE_WEB_PREFERENCES }
}

export function createBrowserRuntime({ windowNow, windowOf, reveal }) {
  let presentedWindow

  const send = (channel, payload) => {
    if (presentedWindow === undefined || presentedWindow.isDestroyed()) return
    presentedWindow.webContents.send(channel, payload)
  }

  const createPane = ({ options } = {}) =>
    createPaneView({
      win: windowNow,
      partition: BROWSER_PROFILE_PARTITION,
      webPreferences: paneWebPreferences({ options }),
      webContents: options?.webContents,
    })

  const panes = createPaneRegistry({
    create: () => createPane(),
    createPopup: ({ options }) => createPane({ options }),
    release: ({ view }) => {
      if (!view.webContents.isDestroyed()) view.webContents.close()
    },
    emit: (paneEvent) => send(PANE_EVENT, paneEvent),
    onNavigate: (report) => send(PANE_NAVIGATED, report),
    onTitle: (report) => send(PANE_TITLED, report),
    focusWindow: (win) => reveal(win),
  })

  return {
    panes,
    attachWindow: (win) => {
      presentedWindow = win
    },
    detachWindow: (win) => {
      if (presentedWindow === win) presentedWindow = undefined
    },
    handleCommand: (sender, request) => {
      const win = trustedWindowOf({ sender, windowOf })
      if (win === undefined) return false
      const command = paneCommandOf(request)
      if (command === null || !validCommand(command)) return false
      return panes.apply(command, { win })
    },
  }
}
