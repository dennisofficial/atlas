import { sendingBrowserKey } from './browser-action-input.js'
import { routePaneInput } from './pane-input.js'

const TRANSPARENT = '#00000000'
const LAYOUT_EVENTS = ['resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']

export function createWindowLayers({
  win,
  View,
  hostBackground = '#252525',
  onShortcut = () => false,
  routeInput = routePaneInput,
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
  let lastInput
  const observeInput = (contents, owner, id) => {
    const handleInput = (event, input) => {
      if (sendingBrowserKey(contents)) return
      if (input.type === 'keyDown') {
        const handled = onShortcut({ win, event, input, id, paneId: id, contents }) === true
        if (handled) event?.preventDefault?.()
      }
      if (blocking()) return
      if (['mouseDown', 'keyDown', 'rawKeyDown'].includes(input.type)) lastInput = owner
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

  const focusTop = () => {
    if (blocking() || covers.size === 0) {
      host.webContents?.focus?.()
      return
    }
    const top = covers.get(activeId) ?? [...covers.values()].at(-1)
    top?.contents?.focus?.()
  }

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
    covers.delete(id)
    cover.stopInput()
    content.removeChildView(cover.view)
    if (activeId === id) activeId = [...covers.keys()].at(-1)
    if (!overlayOpen) focusTop()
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
    if (wasBlocking !== blocking() && (blocking() || restoreBrowserFocus)) focusTop()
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
      const cover = covers.get(activeId)
      if (cover === undefined) return undefined
      if (cover.contents?.isFocused?.() !== true) return undefined
      if (cover.view?.getVisible?.() === false) return undefined
      return activeId
    },
    destroy: () => {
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
