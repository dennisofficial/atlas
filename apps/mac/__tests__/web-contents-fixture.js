const cdpAnswerOf = ({ state, method }) => {
  if (method === 'Page.getFrameTree')
    return { frameTree: { frame: { id: 'F1', loaderId: 'L1', url: state.url } } }
  if (method === 'Accessibility.getFullAXTree') return { nodes: [] }
  if (method === 'Runtime.evaluate') return { result: { value: null } }
  if (method === 'DOM.getDocument') return { root: { nodeId: 1, backendNodeId: 1 } }
  if (method === 'DOM.querySelectorAll') return { nodeIds: [] }
  if (method === 'Page.createIsolatedWorld') return { executionContextId: 1 }
  return {}
}

const worldAnswerOf = ({ state, code }) => {
  if (code.includes('quietWhenSettled')) return { quiet: true }
  if (code.includes('readViewport')) return { width: 800, height: 600 }
  if (code.includes('atlasStamp')) return { url: state.url, mutations: 0, nodes: 10 }
  return null
}

const emitterOf = (handlers) => {
  const listenersOf = (name) => (handlers[name] ??= [])
  const add = (name, handler) => {
    listenersOf(name).push(handler)
  }
  return {
    on: add,
    once: add,
    removeListener: (name, handler) => {
      const list = listenersOf(name)
      const index = list.indexOf(handler)
      if (index >= 0) list.splice(index, 1)
    },
    emit: (name, ...args) => {
      for (const handler of [...listenersOf(name)]) handler(...args)
    },
  }
}

export const fakeContents = ({ url = 'https://example.com/dashboard' } = {}) => {
  const state = {
    url,
    zoom: 1,
    attached: false,
    handlers: {},
    debuggerHandlers: {},
    loads: [],
    inputs: [],
    commands: [],
    worlds: [],
    history: [],
    deleted: 0,
    canGoBack: false,
    canGoForward: false,
  }
  const contents = {
    ...emitterOf(state.handlers),
    debugger: {
      ...emitterOf(state.debuggerHandlers),
      isAttached: () => state.attached,
      attach: (version) => {
        state.attached = true
        state.version = version
      },
      detach: () => {
        state.attached = false
      },
      sendCommand: async (method, ...args) => {
        state.commands.push([method, ...args])
        return cdpAnswerOf({ state, method })
      },
    },
    isDestroyed: () => false,
    getURL: () => state.url,
    getZoomFactor: () => state.zoom,
    isLoading: () => false,
    navigationHistory: {
      canGoBack: () => state.canGoBack,
      canGoForward: () => state.canGoForward,
      goBack: () => state.history.push('back'),
      goForward: () => state.history.push('forward'),
    },
    sendInputEvent: (event) => state.inputs.push(event),
    delete: () => {
      state.deleted += 1
    },
    stop: () => undefined,
    loadURL: async (nextUrl) => {
      state.loads.push(nextUrl)
      state.url = nextUrl
    },
    executeJavaScriptInIsolatedWorld: async (worldId, scripts) => {
      state.worlds.push(worldId)
      return worldAnswerOf({ state, code: scripts.map((script) => script.code).join('\n') })
    },
  }
  return { contents, state }
}
