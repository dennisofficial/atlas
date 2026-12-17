import { paneTargetOf, sessionIdOfPane } from './pane-command.js'
import { validHistory } from './pane-history.js'
import { loadInto, restoreEntry, retryInto, stopInto } from './pane-load.js'
import { windowOpenHandlerOf } from './pane-popups.js'
import { profileIdOf } from './pane-profile.js'
import { pageOf, stateEventOf, tabIdOf } from './pane-state.js'
import { placePane, showPane } from './pane-view.js'
import { watchPane } from './pane-watch.js'

const ZOOM_STEP = 0.5
const ZOOM_MIN = -7
const ZOOM_MAX = 9

const applyZoom = ({ webContents, direction }) => {
  if (direction === 'reset') {
    webContents.setZoomLevel?.(0)
    return
  }
  const current = webContents.getZoomLevel?.() ?? 0
  const next = current + (direction === 'in' ? ZOOM_STEP : -ZOOM_STEP)
  webContents.setZoomLevel?.(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next)))
}

const findInto = ({ entry, text, forward, next }) => {
  const requestId = entry.pane.view.webContents.findInPage?.(text, { forward, findNext: next })
  entry.findText = text
  entry.findRequestId = requestId
}

const stopFindInto = ({ entry }) => {
  entry.pane.view.webContents.stopFindInPage?.('clearSelection')
  entry.findRequestId = undefined
}

export function createPaneRegistry({
  create,
  createPopup,
  release,
  emit = () => undefined,
  onNavigate = () => undefined,
  onTitle = () => undefined,
  onPresented = () => undefined,
  focusWindow = () => undefined,
}) {
  const held = new Map()
  let presentation
  let shownId

  const isCurrent = (entry) => held.get(entry.id) === entry

  const sessionKeyOf = (id) => sessionIdOfPane(id) ?? id
  const discardStale = ({ id, profileId }) => {
    for (const otherId of [...held.keys()]) {
      if (sessionKeyOf(otherId) !== sessionKeyOf(id)) continue
      if (held.get(otherId).profileId === profileId) continue
      closeEntry(otherId, 'discarded')
    }
  }

  const publish = (entry) => {
    if (entry === undefined) return
    if (entry.pane.view.webContents.isDestroyed()) return
    emit(stateEventOf({ entry }))
  }

  const unpresent = () => {
    if (shownId === undefined) return
    shownId = undefined
    onPresented(undefined)
  }

  const attachEntry = (entry) => {
    if (presentation === undefined) return
    entry.layers = presentation.layers
    presentation.layers.addCover({
      id: entry.id,
      view: entry.pane.cover,
      contents: entry.pane.view.webContents,
    })
  }

  const detachEntry = (entry) => {
    const layers = entry.layers
    if (layers === undefined) return
    entry.layers = undefined
    if (presentation?.win.isDestroyed()) return
    layers.removeCover(entry.id)
  }

  const forget = (entry, kind = 'closed') => {
    if (!isCurrent(entry)) return false
    held.delete(entry.id)
    detachEntry(entry)
    emit({ kind, id: entry.id })
    return true
  }

  const adopt = ({ id, openerId, pane, profileId }) => {
    const entry = {
      id,
      openerId,
      pane,
      profileId,
      requested: undefined,
      loading: false,
      error: null,
      crashed: false,
      findText: undefined,
      findRequestId: undefined,
    }
    held.set(id, entry)
    watchPane({
      entry,
      publish,
      emit,
      onNavigate,
      onTitle,
      forget,
      openHandler: windowOpenHandlerOf({
        entry,
        createPopup,
        adopt,
        emit,
        publish,
        isCurrent: () => isCurrent(entry),
      }),
    })
    attachEntry(entry)
    return entry
  }

  const closeEntry = (id, kind) => {
    const entry = held.get(id)
    if (entry === undefined) return false
    forget(entry, kind)
    release(entry.pane)
    return true
  }

  const closeSession = (sessionId) => {
    let closed = false
    for (const id of [...held.keys()]) {
      if (sessionIdOfPane(id) !== sessionId) continue
      closed = closeEntry(id, 'discarded') || closed
    }
    return closed
  }

  const showEntry = (command) => {
    const id = paneTargetOf(command)
    const profileId = profileIdOf(command.profileId)
    discardStale({ id, profileId })
    const known = held.get(id)
    const entry = known ?? adopt({ id, pane: create({ id, profileId }), profileId })
    const current = () => isCurrent(entry)
    if (known === undefined && validHistory(command.history)) {
      entry.requested = command.url
      restoreEntry({ entry, history: command.history, publish, isCurrent: current })
    } else if (entry.requested !== command.url) {
      loadInto({ entry, url: command.url, publish, isCurrent: current })
    }
    placePane({ pane: entry.pane, rect: command.rect, radius: command.radius })
    showPane({ pane: entry.pane, visible: true })
    if (shownId !== id) onPresented(id)
    shownId = id
    entry.layers?.setActive?.(id)
    publish(entry)
    return true
  }

  const show = (command) => {
    const id = paneTargetOf(command)
    for (const [otherId, other] of held) {
      if (otherId !== id) showPane({ pane: other.pane, visible: false })
    }
    return showEntry(command)
  }

  const applyToEntry = (entry, command) => {
    const { webContents } = entry.pane.view
    switch (command.kind) {
      case 'hide':
        showPane({ pane: entry.pane, visible: false })
        if (shownId === entry.id) unpresent()
        break
      case 'setRect':
        placePane({ pane: entry.pane, rect: command.rect, radius: command.radius })
        break
      case 'navigate':
        loadInto({ entry, url: command.url, publish, isCurrent: () => isCurrent(entry) })
        break
      case 'back':
        if (!webContents.navigationHistory.canGoBack()) break
        entry.loading = true
        publish(entry)
        webContents.navigationHistory.goBack()
        break
      case 'forward':
        if (!webContents.navigationHistory.canGoForward()) break
        entry.loading = true
        publish(entry)
        webContents.navigationHistory.goForward()
        break
      case 'reload':
        retryInto({ entry, publish, isCurrent: () => isCurrent(entry) })
        break
      case 'reloadIgnoringCache':
        retryInto({ entry, publish, isCurrent: () => isCurrent(entry), ignoreCache: true })
        break
      case 'stop':
        stopInto({ entry, publish })
        break
      case 'zoom':
        applyZoom({ webContents, direction: command.direction })
        break
      case 'find':
        findInto({ entry, text: command.text, forward: command.forward, next: command.next })
        break
      case 'stopFind':
        stopFindInto({ entry })
        break
      case 'focus':
        webContents.focus()
        break
      case 'setObscured':
        presentation?.layers.setOverlay(command.obscured)
        break
    }
  }

  const apply = (command, { win } = {}) => {
    if (command.kind === 'closeSession') return closeSession(command.sessionId)
    if (command.kind === 'overlay') {
      if (win !== undefined && presentation?.win !== win) return false
      presentation?.layers.setOverlay(command.open, command.regions)
      return true
    }
    if (command.kind === 'show') {
      if (win !== undefined && presentation !== undefined && presentation.win !== win) {
        focusWindow(presentation.win)
        return false
      }
      return show(command)
    }
    const entry = held.get(paneTargetOf(command))
    if (command.kind === 'close') return closeEntry(paneTargetOf(command), 'closed')
    if (entry === undefined) return false
    applyToEntry(entry, command)
    return true
  }

  return {
    apply,
    size: () => held.size,
    ids: () => [...held.keys()],
    has: (id) => held.has(id),
    tabsOf: (sessionId) =>
      [...held.values()]
        .filter((entry) => sessionIdOfPane(entry.id) === sessionId)
        .map((entry) => ({
          id: entry.id,
          tabId: tabIdOf(entry.id),
          ...pageOf(entry),
          presented: entry.id === shownId,
        })),
    targetOf: ({ sessionId, tabId }) => {
      for (const entry of held.values()) {
        if (sessionIdOfPane(entry.id) !== sessionId) continue
        if (tabIdOf(entry.id) !== tabId) continue
        return { entry, presented: entry.id === shownId, current: isCurrent(entry) }
      }
      return undefined
    },
    attach: ({ win, layers }) => {
      if (presentation !== undefined && presentation.win !== win) {
        for (const entry of held.values()) detachEntry(entry)
      }
      presentation = { win, layers }
      for (const entry of held.values()) attachEntry(entry)
      publish(held.get(shownId))
    },
    detach: (win) => {
      if (presentation === undefined) return
      if (win !== undefined && presentation.win !== win) return
      for (const entry of held.values()) detachEntry(entry)
      presentation = undefined
      unpresent()
    },
    destroy: () => {
      for (const entry of held.values()) {
        detachEntry(entry)
        release(entry.pane)
      }
      held.clear()
      presentation = undefined
      unpresent()
    },
  }
}
