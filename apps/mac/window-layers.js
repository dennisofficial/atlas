import { isAgentInput } from './browser-agent-input.js'
import { routePaneInput } from './pane-input.js'

const TRANSPARENT = '#00000000'
const LAYOUT_EVENTS = ['resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']

export function createWindowLayers({
  win,
  View,
  hostBackground = '#252525',
  onShortcut = () => false,
  routeInput = routePaneInput,
  onOperatorInput = () => undefined,
}) {
  const content = win.contentView
  const host = content.children[0]
  if (host === undefined) {
    throw new Error(
      'createWindowLayers needs a BaseWindow whose host WebContentsView is contentView.children[0]; a BrowserWindow webContents cannot be raised above a child view',
    )
  }

  const covers = new Map()
  let overlayOpen = false
  let regions
  const blocking = () => overlayOpen && regions === undefined
  let activeId
  let restoreBrowserFocus = true
  let focusOwed = false
  let lastInput
  const observeInput = (contents, owner, id) => {
    const handleInput = (event, input) => {
      if (isAgentInput({ contents, input })) return
      const pressed = ['mouseDown', 'keyDown', 'rawKeyDown'].includes(input.type)
      if (pressed) onOperatorInput({ paneId: owner === 'browser' ? id : undefined })
      if (input.type === 'keyDown') {
        const handled = onShortcut({ win, event, input, id, paneId: id, contents }) === true
        if (handled) event?.preventDefault?.()
      }
      if (blocking()) return
      if (pressed) lastInput = owner
    }
    contents?.on?.('before-mouse-event', handleInput)
    contents?.on?.('before-input-event', handleInput)
    return () => {
      contents?.off?.('before-mouse-event', handleInput)
      contents?.off?.('before-input-event', handleInput)
    }
  }
  const stopHostInput = observeInput(host.webContents, 'host')

  const raise = (view) => content.addChildView(view)
  const fit = (view) => {
    const { width, height } = win.getContentBounds()
    view.setBounds({ x: 0, y: 0, width, height })
  }

  const paintHost = (transparent) => {
    const background = transparent ? TRANSPARENT : hostBackground
    host.setBackgroundColor(background)
    host.webContents?.setBackgroundColor?.(background)
  }

  const applyLayout = () => {
    fit(host)
  }

  const raiseHost = () => {
    raise(host)
    if (regions !== undefined) routeInput({ win, regions })
  }

  const raiseCovers = () => {
    for (const { view, below } of covers.values()) {
      if (below !== true) raise(view)
    }
    const active = covers.get(activeId)
    if (active !== undefined && active.below !== true) raise(active.view)
  }

  const stack = () => {
    applyLayout()
    if (overlayOpen) return raiseHost()
    raiseCovers()
  }

  const shownId = () => {
    const isShown = (id) => {
      const cover = covers.get(id)
      return cover !== undefined && cover.below !== true && cover.view.getVisible?.() !== false
    }
    return isShown(activeId) ? activeId : [...covers.keys()].filter(isShown).at(-1)
  }

  const focusTop = () => {
    const shown = blocking() ? undefined : covers.get(shownId())
    const contents = shown === undefined ? host.webContents : shown.contents
    contents?.focus?.()
  }

  // webContents.focus() also brings its window to the front on macOS, so a window in the background
  // takes its focus change when the operator returns to it:
  // https://github.com/electron/electron/blob/v45.2.3/shell/browser/api/electron_api_web_contents.cc
  const windowFocused = () => win.isFocused?.() !== false

  const settleFocus = (wanted) => {
    focusOwed = wanted && !windowFocused()
    if (wanted && !focusOwed) focusTop()
  }

  const handleWindowFocus = () => {
    if (focusOwed) settleFocus(true)
  }

  win.on('focus', handleWindowFocus)

  const layout = () => stack()

  for (const event of LAYOUT_EVENTS) win.on(event, layout)

  const addCover = ({ id, view, contents = view.webContents }) => {
    if (typeof id !== 'string' || id === '') throw new TypeError('addCover needs a pane id')
    if (!(view instanceof View)) throw new TypeError('addCover needs a View')
    covers.get(id)?.stopInput()
    covers.set(id, {
      view,
      contents,
      below: false,
      stopInput: observeInput(contents, 'browser', id),
    })
    activeId = id
    raise(view)
    applyLayout()
    if (overlayOpen) raiseHost()
  }

  const removeCover = (id) => {
    const cover = covers.get(id)
    if (cover === undefined) return
    const hostHasFocus = host.webContents?.isFocused?.() === true
    covers.delete(id)
    cover.stopInput()
    content.removeChildView(cover.view)
    if (activeId !== id) return
    activeId = [...covers.keys()].at(-1)
    if (!overlayOpen && !hostHasFocus) settleFocus(true)
  }

  const setOverlay = (open, nextRegions) => {
    const wasBlocking = blocking()
    const wasOpen = overlayOpen
    if (regions !== undefined && nextRegions === undefined) routeInput({ win, regions: null })
    regions = nextRegions
    overlayOpen = open === true
    if (blocking() && !wasBlocking) {
      restoreBrowserFocus =
        lastInput === undefined ? host.webContents?.isFocused?.() !== true : lastInput === 'browser'
    }
    if (wasOpen !== overlayOpen) {
      for (const cover of covers.values()) {
        if (cover.below === true) cover.view.setVisible(!overlayOpen)
      }
      paintHost(overlayOpen)
      stack()
    } else if (regions !== undefined) {
      routeInput({ win, regions })
    }
    if (wasBlocking !== blocking()) settleFocus(blocking() || restoreBrowserFocus)
  }

  const dropOverlayForNewDocument = () => {
    if (overlayOpen) setOverlay(false)
  }
  host.webContents?.on?.('did-navigate', dropOverlayForNewDocument)

  applyLayout()
  paintHost(false)

  return {
    addCover,
    removeCover,
    setOverlay,
    setActive: (id) => {
      const cover = covers.get(id)
      if (cover === undefined) return
      cover.below = false
      activeId = id
      if (!overlayOpen) stack()
    },
    setBelow: (id) => {
      const cover = covers.get(id)
      if (cover === undefined) return
      cover.below = true
      content.addChildView(cover.view, 0)
      if (activeId === id)
        activeId = [...covers.keys()].filter((key) => covers.get(key).below !== true).at(-1)
      if (overlayOpen) cover.view.setVisible(false)
      stack()
    },
    focusedPaneId: () => {
      if (blocking()) return undefined
      const id = shownId()
      if (id === undefined || covers.get(id).contents?.isFocused?.() !== true) return undefined
      return id
    },
    destroy: () => {
      win.off('focus', handleWindowFocus)
      for (const event of LAYOUT_EVENTS) win.off(event, layout)
      host.webContents?.off?.('did-navigate', dropOverlayForNewDocument)
      for (const { view, stopInput } of covers.values()) {
        stopInput()
        content.removeChildView(view)
      }
      stopHostInput()
      covers.clear()
      if (regions !== undefined) routeInput({ win, regions: null })
      if (overlayOpen) paintHost(false)
      overlayOpen = false
      regions = undefined
    },
    hasOverlay: () => overlayOpen,
    size: () => covers.size,
  }
}
