const { contextBridge, ipcRenderer } = require('electron')

const FULLSCREEN_STATE = 'atlas-desktop:fullscreen'
const FULLSCREEN_QUERY = 'atlas-desktop:is-fullscreen'
const PANE_NAVIGATED = 'atlas-desktop:pane-navigated'
const PANE_TITLED = 'atlas-desktop:pane-titled'
const PANE_COMMAND = 'atlas-desktop:pane-command'
const PANE_EVENT = 'atlas-desktop:pane-event'
const PAGE_NAVIGATE = 'atlas-desktop:navigate'
const FOCUS_WINDOW = 'atlas-desktop:focus-window'

const listeners = new Set()
const navigationListeners = new Set()
const pageNavigationListeners = new Set()
const titleListeners = new Set()
const paneEventListeners = new Set()

ipcRenderer.on(FULLSCREEN_STATE, (_event, fullScreen) => {
  for (const listener of listeners) listener(fullScreen === true)
})

ipcRenderer.on(PANE_NAVIGATED, (_event, report) => {
  for (const listener of navigationListeners) listener(report)
})

ipcRenderer.on(PANE_TITLED, (_event, report) => {
  for (const listener of titleListeners) listener(report)
})

ipcRenderer.on(PANE_EVENT, (_event, paneEvent) => {
  for (const listener of paneEventListeners) listener(paneEvent)
})

ipcRenderer.on(PAGE_NAVIGATE, (_event, request) => {
  for (const listener of pageNavigationListeners) {
    try {
      if (listener(request.path) !== true) continue
      ipcRenderer.send(PAGE_NAVIGATE, { requestId: request.requestId })
      return
    } catch {}
  }
})

contextBridge.exposeInMainWorld('atlasDesktop', {
  nativeBrowser: true,
  onNavigate: (listener) => {
    pageNavigationListeners.add(listener)
  },
  offNavigate: (listener) => {
    pageNavigationListeners.delete(listener)
  },
  focusWindow: () => {
    ipcRenderer.send(FOCUS_WINDOW)
  },
  fullScreen: () => ipcRenderer.sendSync(FULLSCREEN_QUERY) === true,
  onFullScreenChange: (listener) => {
    listeners.add(listener)
  },
  offFullScreenChange: (listener) => {
    listeners.delete(listener)
  },
  onPaneNavigated: (listener) => {
    navigationListeners.add(listener)
  },
  offPaneNavigated: (listener) => {
    navigationListeners.delete(listener)
  },
  onPaneTitled: (listener) => {
    titleListeners.add(listener)
  },
  offPaneTitled: (listener) => {
    titleListeners.delete(listener)
  },
  onPaneEvent: (listener) => {
    paneEventListeners.add(listener)
  },
  offPaneEvent: (listener) => {
    paneEventListeners.delete(listener)
  },
  sendPaneCommand: (request) => ipcRenderer.invoke(PANE_COMMAND, request),
})
