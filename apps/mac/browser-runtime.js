import { runBrowserAction } from './browser-action.js'
import { createBrowserControl } from './browser-control.js'
import { validCommand } from './pane-command.js'
import { createPaneView } from './pane-create.js'
import { createPaneRegistry } from './panes.js'
import { paneCommandOf, trustedWindowOf } from './pane-sender.js'

const PANE_EVENT = 'atlas-desktop:pane-event'
const PANE_NAVIGATED = 'atlas-desktop:pane-navigated'
const PANE_TITLED = 'atlas-desktop:pane-titled'

export const PANE_COMMAND = 'atlas-desktop:pane-command'
export const BROWSER_COMMAND = 'atlas-desktop:browser-command'
export const BROWSER_ACTIVITY = 'atlas-desktop:browser-activity'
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

export function createBrowserRuntime({
  windowNow,
  windowOf,
  reveal,
  shortcut = () => false,
  run = runBrowserAction,
}) {
  let presentedWindow
  let control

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
    emit: (paneEvent) => {
      control?.paneEvent(paneEvent)
      send(PANE_EVENT, paneEvent)
    },
    onNavigate: (report) => send(PANE_NAVIGATED, report),
    onTitle: (report) => send(PANE_TITLED, report),
    onPresented: (id) => control?.presented(id),
    focusWindow: (win) => reveal(win),
  })

  control = createBrowserControl({
    panes,
    run,
    send: (activity) => send(BROWSER_ACTIVITY, activity),
  })

  const trusted = (sender) => trustedWindowOf({ sender, windowOf })

  const handleCommand = (sender, request) => {
    const win = trusted(sender)
    if (win === undefined) return false
    const command = paneCommandOf(request)
    if (command === null || !validCommand(command)) return false
    return panes.apply(command, { win })
  }

  const bind = (ipcMain) => {
    ipcMain.handle(PANE_COMMAND, (event, request) => handleCommand(event.sender, request))
    ipcMain.handle(BROWSER_COMMAND, (event, request) => {
      if (trusted(event.sender) === undefined) return null
      return control.control(request)
    })
  }

  return {
    bind,
    handleCommand,
    panes,
    execute: (request, options) => control.execute(request, options),
    onShortcut: (args) => control.key(args) || shortcut(args),
    attachWindow: (win) => {
      presentedWindow = win
      win.on('hide', () => control.setVisible(false))
      win.on('minimize', () => control.setVisible(false))
      win.on('show', () => control.setVisible(true))
      win.on('restore', () => control.setVisible(true))
    },
    detachWindow: (win) => {
      if (presentedWindow !== win) return
      presentedWindow = undefined
      control.close()
    },
  }
}
