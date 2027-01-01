import { runBrowserAction } from './browser-action.js'
import { createBrowserControl } from './browser-control.js'
import { validCommand } from './pane-command.js'
import { createPaneView } from './pane-create.js'
import { createPaneRegistry } from './panes.js'
import { DEFAULT_PROFILE_PARTITION, partitionOfProfile, profileIdOf } from './pane-profile.js'
import { paneCommandOf, trustedWindowOf } from './pane-sender.js'
import { createSignInCall } from './sign-in-actions.js'

const PANE_EVENT = 'atlas-desktop:pane-event'
const PANE_NAVIGATED = 'atlas-desktop:pane-navigated'
const PANE_TITLED = 'atlas-desktop:pane-titled'

export const PANE_COMMAND = 'atlas-desktop:pane-command'
export const BROWSER_COMMAND = 'atlas-desktop:browser-command'
export const BROWSER_ACTIVITY = 'atlas-desktop:browser-activity'
export const BROWSER_OPEN = 'atlas-desktop:browser-open'
export const BROWSER_OPENED = 'atlas-desktop:browser-opened'
export const BROWSER_PROFILE_PARTITION = DEFAULT_PROFILE_PARTITION

export const BROWSER_OPEN_WAIT_MS = 3000

export const BROWSER_OPEN_NO_WINDOW =
  'This session is not on screen in the Atlas Mac app, so Atlas cannot open a tab. Ask the operator to open the session.'

export const BROWSER_OPEN_OFF_SCREEN = 'not-on-screen'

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

export function paneWebPreferences({ options, partition } = {}) {
  const secure =
    partition === undefined
      ? { ...SECURE_WEB_PREFERENCES }
      : { ...SECURE_WEB_PREFERENCES, partition }
  const wanted = options?.webPreferences
  if (wanted === undefined || wanted === null) return secure
  return { ...wanted, ...secure }
}

export function createBrowserRuntime({
  windowNow,
  windowOf,
  reveal,
  shortcut = () => false,
  run = runBrowserAction,
  prepareProfile = () => undefined,
  trackPage = () => undefined,
  signInHost,
  onCommand = () => undefined,
  openWaitMs = BROWSER_OPEN_WAIT_MS,
}) {
  let presentedWindow
  let control
  let openSeq = 0
  const pendingOpens = new Map()

  const send = (channel, payload) => {
    if (presentedWindow === undefined || presentedWindow.isDestroyed()) return
    presentedWindow.webContents.send(channel, payload)
  }

  const createPane = ({ profileId, options } = {}) => {
    const id = profileIdOf(profileId)
    const partition = partitionOfProfile(id)
    prepareProfile({ profileId: id, partition })
    const pane = createPaneView({
      win: windowNow,
      partition,
      webPreferences: paneWebPreferences({ options, partition }),
      webContents: options?.webContents,
    })
    trackPage({ profileId: id, contents: pane.view.webContents })
    return pane
  }

  const panes = createPaneRegistry({
    create: ({ profileId }) => createPane({ profileId }),
    createPopup: ({ profileId, options }) => createPane({ profileId, options }),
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

  const openInBackground = async ({ sessionId, url }) => {
    const opened = panes.openBackground({ sessionId, url })
    await opened.warm
    return { tabId: opened.tabId }
  }

  const askOpen = async ({ sessionId, url, signal }) => {
    const answer = await askRenderer({ sessionId, url, signal })
    if (answer.problem !== BROWSER_OPEN_OFF_SCREEN) return answer
    if (signal?.aborted === true) return { problem: 'The browser action was cancelled' }
    return openInBackground({ sessionId, url })
  }

  const askRenderer = ({ sessionId, url, signal }) =>
    new Promise((resolve) => {
      if (presentedWindow === undefined || presentedWindow.isDestroyed()) {
        resolve({ problem: BROWSER_OPEN_OFF_SCREEN })
        return
      }
      openSeq += 1
      const requestId = `open-${openSeq}`
      let timer
      let done = false
      const finish = (answer) => {
        if (done) return
        done = true
        clearTimeout(timer)
        pendingOpens.delete(requestId)
        signal?.removeEventListener?.('abort', onAbort)
        resolve(answer)
      }
      const onAbort = () => finish({ problem: 'The browser action was cancelled' })
      timer = setTimeout(() => finish({ problem: BROWSER_OPEN_OFF_SCREEN }), openWaitMs)
      pendingOpens.set(requestId, finish)
      if (signal?.aborted === true) {
        onAbort()
        return
      }
      signal?.addEventListener?.('abort', onAbort, { once: true })
      send(BROWSER_OPEN, { requestId, sessionId, url, sentAt: Date.now() })
    })

  const answerOpen = (answer) => {
    if (typeof answer !== 'object' || answer === null) return false
    const requestId = answer.requestId
    if (typeof requestId !== 'string' || requestId === '') return false
    const finish = pendingOpens.get(requestId)
    if (finish === undefined) return false
    if (typeof answer.tabId === 'string' && answer.tabId !== '') {
      finish({ tabId: answer.tabId })
      return true
    }
    if (typeof answer.problem === 'string' && answer.problem !== '') {
      finish({ problem: answer.problem })
      return true
    }
    return false
  }

  const trusted = (sender) => trustedWindowOf({ sender, windowOf })

  const signInsOf = ({ takenOver }) =>
    createSignInCall({
      ...signInHost,
      prepareProfile,
      panes,
      windowNow: () => presentedWindow,
      takenOver,
    })

  control = createBrowserControl({
    panes,
    run,
    openTab: askOpen,
    send: (activity) => send(BROWSER_ACTIVITY, activity),
    ...(signInHost === undefined ? {} : { signInsOf }),
  })

  const handleCommand = (sender, request) => {
    const win = trusted(sender)
    if (win === undefined) return false
    const command = paneCommandOf(request)
    if (command === null || !validCommand(command)) return false
    onCommand(command)
    return panes.apply(command, { win })
  }

  const bind = (ipcMain) => {
    ipcMain.handle(PANE_COMMAND, (event, request) => handleCommand(event.sender, request))
    ipcMain.handle(BROWSER_COMMAND, (event, request) => {
      if (trusted(event.sender) === undefined) return null
      return control.control(request)
    })
    ipcMain.handle(BROWSER_OPENED, (event, answer) => {
      if (trusted(event.sender) === undefined) return false
      return answerOpen(answer)
    })
  }

  return {
    bind,
    handleCommand,
    panes,
    openTab: askOpen,
    execute: (request, options) => control.execute(request, options),
    onShortcut: (args) => control.key(args) || shortcut(args),
    attachWindow: (win) => {
      presentedWindow = win
      win.on('show', () => panes.rewarm())
      win.on('restore', () => panes.rewarm())
      win.webContents.on('did-navigate', () => panes.hideShown())
    },
    detachWindow: (win) => {
      if (presentedWindow !== win) return
      presentedWindow = undefined
      for (const finish of [...pendingOpens.values()]) finish({ problem: BROWSER_OPEN_NO_WINDOW })
      control.close()
    },
  }
}
