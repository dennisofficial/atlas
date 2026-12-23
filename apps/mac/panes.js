import { paneTargetOf, sessionIdOfPane } from './pane-command.js'
import { openBackgroundPane } from './pane-background.js'
import { applyZoom, findInto, stopFindInto } from './pane-find.js'
import { validHistory } from './pane-history.js'
import { loadInto, restoreEntry, retryInto, stopInto } from './pane-load.js'
import { windowOpenHandlerOf } from './pane-popups.js'
import { profileIdOf } from './pane-profile.js'
import { currentUrlOf, profileOfSession, tabsOfSession, targetEntryOf } from './pane-query.js'
import { stateEventOf } from './pane-state.js'
import { placeShownPane, showPane, warmPane } from './pane-view.js'
import { watchPane } from './pane-watch.js'

const DEFAULT_RECT = { x: 0, y: 0, width: 1280, height: 800 }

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
  let lastRect = DEFAULT_RECT

  const isCurrent = (entry) => held.get(entry.id) === entry

  const rememberRect = (rect) => {
    if (rect !== undefined) lastRect = rect
  }

  const warmEntry = (entry) =>
    warmPane({ pane: entry.pane, rect: lastRect }).then(() => {
      if (shownId !== entry.id) entry.layers?.setBelow?.(entry.id)
    })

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
    } else if (entry.requested !== command.url && currentUrlOf(entry) !== command.url) {
      loadInto({ entry, url: command.url, publish, isCurrent: current })
    }
    rememberRect(command.rect)
    placeShownPane({ pane: entry.pane, command })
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
        placeShownPane({ pane: entry.pane, command })
        if (shownId === entry.id) rememberRect(command.rect)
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
        if (presentation?.win.isFocused?.() !== false) webContents.focus()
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
    hideShown: () => {
      const entry = held.get(shownId)
      if (entry !== undefined) applyToEntry(entry, { kind: 'hide' })
    },
    openBackground: ({ sessionId, url, profileId }) =>
      openBackgroundPane({
        sessionId,
        url,
        profileId: profileIdOf(
          profileId ?? profileOfSession({ entries: held.values(), sessionId }),
        ),
        create,
        adopt,
        emit,
        publish,
        isCurrent,
        warmEntry,
      }),
    rewarm: () => {
      for (const entry of held.values()) {
        if (entry.id !== shownId) warmEntry(entry)
      }
    },
    tabsOf: (sessionId) => tabsOfSession({ entries: [...held.values()], shownId, sessionId }),
    targetOf: ({ sessionId, tabId }) =>
      targetEntryOf({ entries: held.values(), shownId, isCurrent, sessionId, tabId }),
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
