const { contextBridge, ipcRenderer } = require('electron')

const FULLSCREEN_STATE = 'atlas-desktop:fullscreen'
const FULLSCREEN_QUERY = 'atlas-desktop:is-fullscreen'
const PANE_NAVIGATED = 'atlas-desktop:pane-navigated'
const PANE_TITLED = 'atlas-desktop:pane-titled'
const PANE_COMMAND = 'atlas-desktop:pane-command'
const PANE_EVENT = 'atlas-desktop:pane-event'
const BROWSER_COMMAND = 'atlas-desktop:browser-command'
const BROWSER_ACTIVITY = 'atlas-desktop:browser-activity'
const BROWSER_OPEN = 'atlas-desktop:browser-open'
const BROWSER_OPENED = 'atlas-desktop:browser-opened'
const PAGE_NAVIGATE = 'atlas-desktop:navigate'
const FOCUS_WINDOW = 'atlas-desktop:focus-window'
const SHORTCUT = 'atlas-desktop:shortcut'
const CONTROLS_READY = 'atlas-desktop:controls-ready'
const QUIT_REQUEST = 'atlas-desktop:quit-request'
const QUIT_ANSWER = 'atlas-desktop:quit-answer'
const FOCUS_HOST = 'atlas-desktop:focus-host'

const listeners = new Set()
const navigationListeners = new Set()
const pageNavigationListeners = new Set()
const titleListeners = new Set()
const paneEventListeners = new Set()
const browserActivityListeners = new Set()
const browserOpenListeners = new Set()
const profileListeners = new Set()
const shortcutListeners = new Set()
const quitListeners = new Set()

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

ipcRenderer.on(BROWSER_ACTIVITY, (_event, activity) => {
  for (const listener of browserActivityListeners) listener(activity)
})

ipcRenderer.on(BROWSER_OPEN, (_event, request) => {
  for (const listener of browserOpenListeners) listener(request)
})

ipcRenderer.on('atlas-desktop:profile-changed', (_event, change) => {
  for (const listener of profileListeners) listener(change)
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

ipcRenderer.on(SHORTCUT, (_event, shortcut) => {
  for (const listener of shortcutListeners) listener(shortcut)
})

ipcRenderer.on(QUIT_REQUEST, (_event, request) => {
  for (const listener of quitListeners) listener(request)
})

contextBridge.exposeInMainWorld('atlasDesktop', {
  nativeBrowser: true,
  paneInputRegions: process.platform === 'darwin',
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
  onBrowserActivity: (listener) => {
    browserActivityListeners.add(listener)
  },
  offBrowserActivity: (listener) => {
    browserActivityListeners.delete(listener)
  },
  onBrowserOpen: (listener) => {
    browserOpenListeners.add(listener)
  },
  offBrowserOpen: (listener) => {
    browserOpenListeners.delete(listener)
  },
  browserOpened: (answer) => ipcRenderer.invoke(BROWSER_OPENED, answer),
  browserControl: (request) => ipcRenderer.invoke(BROWSER_COMMAND, request),
  browserProfile: (request) => ipcRenderer.invoke('atlas-desktop:profile', request),
  onProfileChanged: (listener) => {
    profileListeners.add(listener)
  },
  offProfileChanged: (listener) => profileListeners.delete(listener),
  onShortcut: (listener) => {
    shortcutListeners.add(listener)
  },
  offShortcut: (listener) => {
    shortcutListeners.delete(listener)
  },
  onQuitRequest: (listener) => {
    quitListeners.add(listener)
    ipcRenderer.send(CONTROLS_READY)
  },
  offQuitRequest: (listener) => {
    quitListeners.delete(listener)
  },
  answerQuit: (request) => ipcRenderer.invoke(QUIT_ANSWER, request),
  focusHost: () => ipcRenderer.invoke(FOCUS_HOST),
  sendPaneCommand: (request) => ipcRenderer.invoke(PANE_COMMAND, request),
})
