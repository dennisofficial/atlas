export const axTree = (spec) => {
  let seq = 100
  const nodes = []
  const visit = (node, parentId) => {
    seq += 1
    const id = String(seq)
    const entry = { nodeId: id, ignored: node.ignored === true, properties: [] }
    if (node.role !== undefined) entry.role = { type: 'role', value: node.role }
    if (node.name !== undefined) entry.name = { type: 'computedString', value: node.name }
    if (node.value !== undefined) entry.value = { type: 'computedString', value: node.value }
    if (node.backend !== undefined) entry.backendDOMNodeId = node.backend
    if (parentId !== undefined) entry.parentId = parentId
    entry.childIds = (node.children ?? []).map((child) => visit(child, id))
    for (const [name, value] of Object.entries(node.props ?? {}))
      entry.properties.push({ name, value: { type: 'booleanOrUndefined', value } })
    nodes.push(entry)
    return id
  }
  for (const node of spec) visit(node, undefined)
  return nodes
}

export const signInAx = () =>
  axTree([
    {
      role: 'RootWebArea',
      name: 'Sign in',
      backend: 1,
      children: [
        { role: 'heading', name: 'Welcome back', backend: 2, props: { level: 1 } },
        {
          role: 'navigation',
          name: '',
          backend: 3,
          children: [
            { role: 'link', name: 'Docs', backend: 4 },
            { role: 'link', name: 'Pricing', backend: 5 },
          ],
        },
        {
          role: 'main',
          name: '',
          backend: 6,
          children: [
            { role: 'StaticText', name: 'Atlas loads MCP servers from …', backend: 7 },
            {
              role: 'textbox',
              name: 'Email',
              value: 'a@b.co',
              backend: 8,
              props: { required: 'true' },
            },
            { role: 'checkbox', name: 'Remember me', backend: 9, props: { checked: 'false' } },
            { role: 'button', name: 'Sign in', backend: 10, props: { disabled: 'true' } },
          ],
        },
      ],
    },
  ])

export const fakeImage = ({ width = 1600, height = 1200 } = {}) => {
  const state = { resized: undefined, quality: undefined }
  const image = {
    isEmpty: () => false,
    getSize: () => ({ width, height }),
    resize: ({ width: nextWidth, height: nextHeight }) => {
      state.resized = { width: nextWidth, height: nextHeight }
      return image
    },
    toJPEG: (quality) => {
      state.quality = quality
      return Buffer.from('jpeg-bytes')
    },
  }
  return { image, state }
}

const laterOf = (state) => state.snapshots > 1

const emitNavigation = (state) => {
  for (const handler of state.handlers['did-start-navigation'] ?? [])
    handler({ url: state.url, isMainFrame: true, isSameDocument: false })
  for (const handler of state.handlers['did-stop-loading'] ?? []) handler()
}

const frameOf = ({ state, frameId, loaderId, url, parentId, childFrames = [] }) => ({
  frame: {
    id: frameId,
    loaderId,
    url,
    ...(parentId === undefined ? {} : { parentId }),
  },
  childFrames,
})

const frameTreeOf = (state, sessionId) => {
  if (sessionId !== undefined) {
    return state.sessionTrees?.[sessionId] ?? { frame: { id: sessionId, loaderId: 'L1', url: '' } }
  }
  return (
    state.frameTree ??
    frameOf({ state, frameId: 'F1', loaderId: state.loaderId ?? 'L1', url: state.url })
  )
}

const axOf = (state, params, sessionId) => {
  if (params?.frameId !== undefined) return state.frameAx?.[params.frameId] ?? []
  if (sessionId !== undefined) return state.sessionAx?.[sessionId] ?? []
  state.snapshots += 1
  const later = laterOf(state)
  return (later ? (state.afterAx ?? state.ax) : state.ax) ?? []
}

const quadsOf = (state, params) => {
  state.quadsBackend = params.backendNodeId
  const next = state.points !== undefined ? state.points.shift() : state.point
  if (next === undefined) return [[0, 0, 10, 0, 10, 10, 0, 10]]
  if (next.error !== undefined) return []
  return [
    [
      next.x - 5,
      next.y - 5,
      next.x + 5,
      next.y - 5,
      next.x + 5,
      next.y + 5,
      next.x - 5,
      next.y + 5,
    ],
  ]
}

const callResultOf = (state, params) => {
  const code = params.functionDeclaration ?? ''
  if (code.includes('atlasFocus')) return state.focus ?? { focused: true, password: false }
  if (code.includes('atlasRead'))
    return state.field ?? { value: 'hello', length: 5, password: false }
  if (code.includes('atlasChoose')) return state.option ?? { label: 'Canada' }
  if (code.includes('atlasScroll')) return state.scrollTo ?? { x: 0, y: 120 }
  if (code.includes('atlasOverlaps')) return state.overlaps ?? true
  if (code.includes('atlasPageInfo')) return null
  return null
}

const describedOf = (state, params) => {
  if (params.nodeId !== undefined && state.nodes?.[params.nodeId] !== undefined)
    return state.nodes[params.nodeId]
  if (params.backendNodeId !== undefined && state.nodeInfo?.[params.backendNodeId] !== undefined)
    return { backendNodeId: params.backendNodeId, ...state.nodeInfo[params.backendNodeId] }
  const attributes = state.attributes?.[params.backendNodeId] ?? []
  return {
    backendNodeId: params.backendNodeId,
    attributes,
    ...(state.frameIds?.[params.backendNodeId] === undefined
      ? {}
      : { frameId: state.frameIds[params.backendNodeId] }),
    ...(state.contentDocuments?.[params.backendNodeId] === undefined
      ? {}
      : { contentDocument: { nodeId: state.contentDocuments[params.backendNodeId] } }),
  }
}

const cdpDefault =
  (state) =>
  async ({ method, params, sessionId }) => {
    if (method === 'Page.getFrameTree') return { frameTree: frameTreeOf(state, sessionId) }
    if (method === 'Accessibility.getFullAXTree') return { nodes: axOf(state, params, sessionId) }
    if (method === 'Page.createIsolatedWorld') return { executionContextId: 1 }
    if (method === 'Runtime.evaluate') {
      if (typeof state.evaluate === 'function') {
        const custom = state.evaluate({ params, sessionId })
        if (custom !== undefined) return custom
      }
      if (String(params.expression).includes('data-atlas-scan'))
        return { result: { value: { candidates: state.candidates ?? [] } } }
      if (String(params.expression).includes('innerWidth')) return { result: { value: state.size } }
      if (String(params.expression).includes('atlasPageInfo')) {
        state.snapshots += 0
        return {
          result: {
            value: {
              title:
                laterOf(state) && state.afterTitle !== undefined
                  ? state.afterTitle
                  : (state.title ?? 'Fixture'),
              url: laterOf(state) && state.afterUrl !== undefined ? state.afterUrl : state.url,
              scrollY: 0,
              scrollMax: state.scrollMax ?? 0,
            },
          },
        }
      }
      return { result: { value: null } }
    }
    if (method === 'DOM.getDocument') return { root: { nodeId: 1, backendNodeId: 1 } }
    if (method === 'DOM.querySelectorAll') return { nodeIds: [] }
    if (method === 'DOM.querySelector') return { nodeId: 0 }
    if (method === 'DOM.describeNode') return { node: describedOf(state, params) }
    if (method === 'DOM.getContentQuads') return { quads: quadsOf(state, params) }
    if (method === 'DOM.scrollIntoViewIfNeeded') return {}
    if (method === 'DOM.resolveNode')
      return { object: { objectId: `obj-${params.backendNodeId ?? params.nodeId}` } }
    if (method === 'Runtime.callFunctionOn')
      return { result: { value: callResultOf(state, params) } }
    if (method === 'DOM.getNodeForLocation') {
      const hit = state.hits !== undefined ? state.hits.shift() : state.hit
      return {
        backendNodeId:
          hit?.target === true ? state.quadsBackend : (hit?.backendNodeId ?? state.quadsBackend),
        frameId: hit?.frameId ?? state.hitFrame ?? state.frameId ?? 'F1',
      }
    }
    if (method === 'DOM.getFrameOwner')
      return { backendNodeId: state.frameOwners?.[params.frameId] ?? 0 }
    return {}
  }

export const fakeContents = ({
  url = 'https://example.com/dashboard?secret=1',
  zoom = 1,
  size = { width: 800, height: 600 },
} = {}) => {
  const state = {
    url,
    zoom,
    size,
    destroyed: false,
    inputs: [],
    focused: 0,
    typed: [],
    deleted: 0,
    handlers: {},
    loads: [],
    scripts: [],
    worldCodes: [],
    worldCalls: [],
    snapshots: 0,
    ax: [],
    afterAx: undefined,
    title: 'Fixture',
    quiet: true,
    navigateOn: 'subframe',
    afterUrl: undefined,
    afterTitle: undefined,
    world: undefined,
    capture: async () => fakeImage().image,
    loadError: undefined,
    holdLoad: false,
    execute: undefined,
    attached: false,
    attachCalls: 0,
    detachCalls: 0,
    cdpCalls: [],
    cdp: undefined,
    loaderId: 'L1',
    frameId: 'F1',
    history: [],
    canGoBack: false,
    canGoForward: false,
  }
  const listenersOf = (name) => (state.handlers[name] ??= [])
  const debuggerListeners = {}
  const debuggerOn = (name) => (debuggerListeners[name] ??= [])
  state.debuggerListeners = debuggerOn
  const emitDebugger = (name, ...args) => {
    for (const handler of [...debuggerOn(name)]) handler(...args)
  }
  const debugger_ = {
    isAttached: () => state.attached,
    attach: () => {
      state.attachCalls += 1
      if (state.attached) throw new Error('Debugger is already attached to the target')
      state.attached = true
      queueMicrotask(() => {
        for (const sessionId of state.childSessions ?? [])
          emitDebugger(
            'message',
            {},
            'Target.attachedToTarget',
            { sessionId, targetInfo: { type: 'iframe', targetId: sessionId } },
            '',
          )
      })
    },
    detach: () => {
      state.detachCalls += 1
      state.attached = false
      emitDebugger('detach', {}, 'target closed')
    },
    on: (name, handler) => {
      debuggerOn(name).push(handler)
    },
    removeListener: (name, handler) => {
      const list = debuggerOn(name)
      const index = list.indexOf(handler)
      if (index >= 0) list.splice(index, 1)
    },
    sendCommand: async (method, params = {}, sessionId) => {
      if (!state.attached) throw new Error('Debugger is not attached to the target')
      const call = { method, params, sessionId }
      state.cdpCalls.push(call)
      if (state.cdp !== undefined) {
        const answer = state.cdp(call)
        if (answer instanceof Error) throw answer
        return answer
      }
      return cdpDefault(state)(call)
    },
  }
  const contents = {
    debugger: debugger_,
    get session() {
      return state.session
    },
    isDestroyed: () => state.destroyed,
    getURL: () => state.url,
    getZoomFactor: () => state.zoom,
    isLoading: () => state.holdLoad,
    navigationHistory: {
      canGoBack: () => state.canGoBack === true,
      canGoForward: () => state.canGoForward === true,
      goBack: () => {
        state.history.push('back')
        queueMicrotask(() => emitNavigation(state))
      },
      goForward: () => {
        state.history.push('forward')
        queueMicrotask(() => emitNavigation(state))
      },
    },
    reload: () => {
      state.history.push('reload')
      queueMicrotask(() => emitNavigation(state))
    },
    on: (name, handler) => {
      listenersOf(name).push(handler)
      if (name !== 'did-start-navigation') return
      queueMicrotask(() => handler({ isMainFrame: false, isSameDocument: false }))
    },
    once: (name, handler) => {
      listenersOf(name).push(handler)
    },
    removeListener: (name, handler) => {
      const list = listenersOf(name)
      const index = list.indexOf(handler)
      if (index >= 0) list.splice(index, 1)
    },
    sendInputEvent: (event) => {
      state.inputs.push(event)
      if (state.navigateOn !== 'main' || event.type !== 'mouseUp') return
      for (const handler of listenersOf('did-start-navigation'))
        handler({ isMainFrame: true, isSameDocument: false })
    },
    focus: () => {
      state.focused += 1
    },
    insertText: (text) => {
      state.typed.push(text)
    },
    delete: () => {
      state.deleted += 1
    },
    loadURL: (nextUrl) => {
      state.loads.push(nextUrl)
      if (state.loadError !== undefined) return Promise.reject(new Error(state.loadError))
      if (state.holdLoad) return new Promise(() => undefined)
      state.url = nextUrl
      return Promise.resolve()
    },
    capturePage: () => state.capture(),
    executeJavaScript: (script) => {
      state.scripts.push(script)
      if (state.execute !== undefined) return Promise.resolve(state.execute(script))
      return Promise.resolve(null)
    },
    executeJavaScriptInIsolatedWorld: (_worldId, scripts) => {
      const code = Array.isArray(scripts) ? scripts.map((script) => script.code).join('\n') : ''
      state.worldCodes.push(code)
      const call = callOf(code)
      state.worldCalls.push(call)
      const answers = state.world === undefined ? worldDefault(state, call) : state.world(call)
      return Promise.resolve(answers)
    },
  }
  return { contents, state }
}

const worldDefault = (state, { name }) => {
  if (name === 'quietWhenSettled') return { quiet: state.quiet ?? true }
  if (name === 'readViewport') return state.size
  return null
}

const callOf = (code) => {
  const name = /atlasPageCall = "(.*?)"/.exec(code)?.[1] ?? ''
  const mark = '.apply(null, '
  const tail = code.slice(code.lastIndexOf(mark) + mark.length)
  const args = JSON.parse(tail.slice(0, tail.lastIndexOf(')')))
  return { name, args }
}

export const emitCdp = ({ state, method, params = {}, sessionId }) => {
  for (const handler of state.debuggerListeners?.('message') ?? [])
    handler({}, method, params, sessionId)
}

export const navigateNow = ({ state }) => {
  for (const handler of state.handlers['did-start-navigation'] ?? [])
    handler({ url: state.url, isSameDocument: false, isMainFrame: true })
}

export const inputTypesOf = (state) => state.inputs.map((event) => event.type)

export const pointerOf = () => {
  const moves = []
  const pointer = (event) => moves.push(event)
  pointer.moves = moves
  return pointer
}

export const signInContents = () => {
  const fake = fakeContents({ url: 'https://example.org/login' })
  fake.state.ax = signInAx()
  fake.state.title = 'Sign in'
  return fake
}

export const methodCallsOf = (state, method) =>
  state.cdpCalls.filter((call) => call.method === method)
