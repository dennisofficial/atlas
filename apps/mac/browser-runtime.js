import { View, WebContentsView } from 'electron'

import { ENavigation, paneNavigationOf } from './links.js'
import { validCommand } from './pane-command.js'
import { createPaneRegistry } from './panes.js'
import { paneCommandOf, trustedWindowOf } from './pane-sender.js'
import { attachContextMenu, sendToBrowser } from './window-chrome.js'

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

  const createPane = ({ options } = {}) => {
    const view = new WebContentsView({
      ...(options?.webContents === undefined ? {} : { webContents: options.webContents }),
      webPreferences: paneWebPreferences({ options }),
    })
    view.webContents.on('will-navigate', (event) => {
      const plan = paneNavigationOf(event.url)
      if (plan.kind === ENavigation.Browser) sendToBrowser({ event, url: plan.url })
    })
    attachContextMenu({ win: windowNow, contents: view.webContents })
    const clip = new View()
    clip.addChildView(view)
    const cover = new View()
    cover.addChildView(clip)
    cover.setVisible(false)
    return { cover, clip, view }
  }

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
