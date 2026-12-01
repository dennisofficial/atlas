import { placePane, showPane } from './pane-view.js'

const DEFAULT_PANE_ID = 'default'

// One view per preview tab, kept alive for as long as the target exists: switching a session or a
// tab is a visibility change, never a reload. The cap is memory, not policy — past it the least
// recently shown view is destroyed, which is the only way a tab ever loses its page.
export const PANE_TARGET_LIMIT = 20

const ERR_ABORTED = -3

export function paneTargetOf(command) {
  return typeof command.id === 'string' && command.id !== '' ? command.id : DEFAULT_PANE_ID
}

function validRect(rect) {
  return (
    typeof rect === 'object' &&
    rect !== null &&
    ['x', 'y', 'width', 'height'].every((key) => typeof rect[key] === 'number')
  )
}

function validRadius(radius) {
  return radius === undefined || (typeof radius === 'number' && radius >= 0)
}

export function validCommand(command) {
  if (typeof command !== 'object' || command === null) return false
  if (command.id !== undefined && typeof command.id !== 'string') return false
  switch (command.kind) {
    case 'show':
      return (
        typeof command.url === 'string' && validRect(command.rect) && validRadius(command.radius)
      )
    case 'hide':
    case 'back':
    case 'forward':
    case 'reload':
    case 'stop':
      return true
    case 'setRect':
      return validRect(command.rect) && validRadius(command.radius)
    case 'navigate':
      return typeof command.url === 'string'
    case 'setObscured':
      return typeof command.obscured === 'boolean'
    default:
      return false
  }
}

function loadInto({ entry, url }) {
  entry.requested = url
  entry.pane.view.webContents.loadURL(url).catch((error) => {
    console.error(`[pane] ${url} did not load`, error)
  })
}

function watchNavigation({ entry, onNavigate, onTitle }) {
  const { id } = entry
  const { webContents } = entry.pane.view
  // A page redirects and follows its own links, so what the view was last asked for is not where it
  // is now: `show` has to know the address it actually committed or it reloads the page on every
  // tab switch. Every committed navigation moves the view, so it moves what it was asked for too.
  const followed = (url) => {
    entry.requested = url
    onNavigate({ id, url })
  }
  webContents.on('did-navigate', (_event, url) => followed(url))
  webContents.on('did-fail-load', (_event, errorCode, errorDescription, failedUrl, isMainFrame) => {
    if (!isMainFrame || errorCode === ERR_ABORTED) return
    console.error(`[pane] ${failedUrl} answered ${errorCode} ${errorDescription}`)
    // The view keeps whatever it was showing, so tell the interface where it actually is instead of
    // leaving an address bar that names a page nobody can see.
    const at = webContents.getURL()
    if (at !== '') followed(at)
  })
  webContents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (isMainFrame) followed(url)
  })
  webContents.on('page-title-updated', (_event, title) => onTitle({ id, title }))
}

export function createPaneRegistry({
  create,
  release,
  limit = PANE_TARGET_LIMIT,
  onNavigate = () => undefined,
  onTitle = () => undefined,
}) {
  const held = new Map()
  let clock = 0

  const trim = () => {
    while (held.size > limit) {
      let victim
      for (const entry of held.values()) {
        if (victim === undefined || entry.shownAt < victim.shownAt) victim = entry
      }
      if (victim === undefined) return
      held.delete(victim.id)
      release(victim.pane)
    }
  }

  const createFor = (id) => {
    const entry = { id, pane: create(id), shownAt: ++clock, requested: undefined }
    watchNavigation({ entry, onNavigate, onTitle })
    held.set(id, entry)
    trim()
    return held.get(id) ?? entry
  }

  const show = (command) => {
    const id = paneTargetOf(command)
    for (const [otherId, other] of held) {
      if (otherId !== id) showPane({ pane: other.pane, visible: false })
    }
    const entry = held.get(id) ?? createFor(id)
    if (entry.requested !== command.url) loadInto({ entry, url: command.url })
    placePane({ pane: entry.pane, rect: command.rect, radius: command.radius })
    showPane({ pane: entry.pane, visible: true })
    entry.shownAt = ++clock
  }

  const apply = (command) => {
    if (command.kind === 'show') {
      show(command)
      return
    }
    const entry = held.get(paneTargetOf(command))
    if (entry === undefined) return
    switch (command.kind) {
      case 'hide':
        showPane({ pane: entry.pane, visible: false })
        break
      case 'setRect':
        placePane({ pane: entry.pane, rect: command.rect, radius: command.radius })
        break
      case 'navigate':
        loadInto({ entry, url: command.url })
        break
      case 'back':
        entry.pane.view.webContents.navigationHistory.goBack()
        break
      case 'forward':
        entry.pane.view.webContents.navigationHistory.goForward()
        break
      case 'reload':
        entry.pane.view.webContents.reload()
        break
      case 'stop':
        entry.pane.view.webContents.stop()
        break
      case 'setObscured':
        showPane({ pane: entry.pane, visible: !command.obscured })
        break
    }
  }

  return {
    apply,
    size: () => held.size,
    ids: () => [...held.keys()],
    destroy: () => {
      for (const entry of held.values()) release(entry.pane)
      held.clear()
    },
  }
}
