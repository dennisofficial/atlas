import { createPaneRegistry } from '../panes.js'

const fakeView = (id) => {
  const state = {
    id,
    url: '',
    loads: [],
    bounds: undefined,
    cover: undefined,
    clip: undefined,
    radius: undefined,
    visible: false,
    history: [],
    handlers: {},
  }
  const view = {
    webContents: {
      on: (name, handler) => {
        state.handlers[name] = handler
      },
      getURL: () => state.url,
      loadURL: (url) => {
        state.loads.push(url)
        state.url = url
        return Promise.resolve()
      },
      close: () => state.history.push('close'),
      navigationHistory: {
        goBack: () => state.history.push('back'),
        goForward: () => state.history.push('forward'),
      },
      reload: () => state.history.push('reload'),
      stop: () => state.history.push('stop'),
    },
    setBounds: (rect) => {
      state.bounds = rect
    },
  }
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
  }
  return { view, state, pane: { cover, clip, view } }
}

export const registryWith = (limit, extra = {}) => {
  const made = new Map()
  const released = []
  const registry = createPaneRegistry({
    create: (id) => {
      const one = fakeView(id)
      made.set(id, one)
      return one.pane
    },
    release: (pane) => {
      for (const [id, one] of made) if (one.pane === pane) released.push(id)
    },
    ...(limit === undefined ? {} : { limit }),
    ...extra,
  })
  const at = (id) => made.get(id).state
  return { registry, released, at }
}
