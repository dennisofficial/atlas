import { createPaneRegistry } from '../panes.js'

const fakeView = (id) => {
  const state = {
    id,
    url: '',
    title: '',
    loads: [],
    bounds: undefined,
    cover: undefined,
    clip: undefined,
    radius: undefined,
    visible: false,
    history: [],
    restored: [],
    handlers: {},
    entries: [],
    activeIndex: 0,
    openHandler: undefined,
    focused: false,
    destroyed: false,
    rejectUrls: [],
    holdUrls: [],
    restoreError: undefined,
    restoreReject: undefined,
    zoomLevel: 0,
    throttles: [],
    backgroundThrottling: true,
    finds: [],
    stoppedFinds: [],
    findRequestId: 0,
  }
  const alive = () => {
    if (state.destroyed) throw new Error('Object has been destroyed')
  }
  const view = {
    webContents: {
      on: (name, handler) => {
        state.handlers[name] = handler
      },
      setWindowOpenHandler: (handler) => {
        state.openHandler = handler
      },
      getURL: () => {
        alive()
        return state.url
      },
      getTitle: () => {
        alive()
        return state.title
      },
      isDestroyed: () => state.destroyed,
      focus: () => {
        state.focused = true
      },
      loadURL: (url) => {
        alive()
        state.loads.push(url)
        if (state.rejectUrls.includes(url)) {
          return Promise.reject(new Error(`ERR_FAILED ${url}`))
        }
        if (state.holdUrls.includes(url)) return new Promise(() => undefined)
        state.url = url
        return Promise.resolve()
      },
      close: () => state.history.push('close'),
      navigationHistory: {
        goBack: () => {
          state.activeIndex -= 1
          state.history.push('back')
        },
        goForward: () => {
          state.activeIndex += 1
          state.history.push('forward')
        },
        canGoBack: () => {
          alive()
          return state.activeIndex > 0
        },
        canGoForward: () => {
          alive()
          return state.activeIndex < state.entries.length - 1
        },
        getAllEntries: () => {
          alive()
          return state.entries.map((url) => ({ url }))
        },
        getActiveIndex: () => {
          alive()
          return state.activeIndex
        },
        restore: ({ entries, index }) => {
          if (state.restoreError !== undefined) throw new Error(state.restoreError)
          if (state.restoreReject !== undefined) {
            return Promise.reject(new Error(state.restoreReject))
          }
          state.restored.push({ entries: entries.map((entry) => entry.url), index })
          state.entries = entries.map((entry) => entry.url)
          state.activeIndex = index
          state.url = entries[index].url
          return Promise.resolve()
        },
      },
      reload: () => state.history.push('reload'),
      reloadIgnoringCache: () => state.history.push('reload-ignoring-cache'),
      stop: () => state.history.push('stop'),
      getBackgroundThrottling: () => state.backgroundThrottling,
      setBackgroundThrottling: (value) => {
        state.backgroundThrottling = value
        state.throttles.push(value)
      },
      getZoomLevel: () => state.zoomLevel,
      setZoomLevel: (level) => {
        state.zoomLevel = level
      },
      findInPage: (text, options) => {
        state.finds.push({ text, options })
        state.findRequestId += 1
        return state.findRequestId
      },
      stopFindInPage: (action) => state.stoppedFinds.push(action),
    },
    setBounds: (rect) => {
      state.bounds = rect
    },
  }
  state.destroy = () => {
    state.destroyed = true
    state.handlers.destroyed?.()
  }
  state.contents = view.webContents
  const clip = {
    setBounds: (rect) => {
      state.clip = rect
    },
    setBackgroundBlur: () => undefined,
    setBorderRadius: (radius) => {
      state.radius = radius
    },
  }
  const cover = {
    setBounds: (rect) => {
      state.cover = rect
    },
    setVisible: (visible) => {
      state.visible = visible
    },
    getVisible: () => state.visible,
  }
  return { view, state, pane: { cover, clip, view } }
}

export const RECT = { x: 512, y: 64, width: 704, height: 832 }
export const OTHER_RECT = { x: 0, y: 0, width: 320, height: 200 }
export const URL_A = 'https://example.com/a'
export const URL_B = 'https://example.com/b'

export const statesOf = (events) =>
  events.filter((event) => event.kind === 'state').map((event) => ({ ...event }))

export const lastStateOf = (events, id) =>
  statesOf(events)
    .filter((event) => event.id === id)
    .at(-1)

export const registryWith = (limit, extra = {}) => {
  const made = new Map()
  const released = []
  const created = []
  const creates = []
  const popups = []
  const registry = createPaneRegistry({
    create: ({ id, profileId }) => {
      const one = fakeView(id)
      made.set(id, one)
      creates.push({ id, profileId })
      extra.decorate?.(one.state, id)
      return one.pane
    },
    createPopup: ({ id, options, profileId }) => {
      const one = fakeView(id)
      made.set(id, one)
      created.push(id)
      popups.push({ id, options, profileId })
      extra.decorate?.(one.state, id)
      return one.pane
    },
    release: (pane) => {
      for (const [id, one] of made) if (one.pane === pane) released.push(id)
    },
    ...(limit === undefined ? {} : { limit }),
    ...extra,
  })
  const at = (id) => made.get(id).state
  return { registry, released, created, creates, popups, at }
}

export const layersWith = () => {
  const added = []
  const removed = []
  const overlays = []
  const covers = new Map()
  const active = []
  return {
    added,
    removed,
    overlays,
    active,
    covers,
    addCover: ({ id, view, contents }) => {
      added.push(id)
      covers.set(id, { cover: view, contents })
    },
    removeCover: (id) => removed.push(id),
    setActive: (id) => active.push(id),
    setOverlay: (open) => overlays.push(open),
    destroy: () => undefined,
  }
}

export const windowWith = ({ destroyed = false } = {}) => ({
  isDestroyed: () => destroyed,
  webContents: { send: () => undefined },
})
