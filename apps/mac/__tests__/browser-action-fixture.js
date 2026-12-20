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

const itemsOf = (state) => {
  state.snapshots += 1
  if (state.snapshots === 1) return state.items ?? []
  return state.afterItems ?? state.items ?? []
}

const worldDefault = (state, { name }) => {
  if (name === 'snapshotWalker') {
    const items = itemsOf(state)
    const later = state.snapshots > 1
    return {
      items,
      title:
        later && state.afterTitle !== undefined ? state.afterTitle : (state.title ?? 'Fixture'),
      url: later && state.afterUrl !== undefined ? state.afterUrl : state.url,
      scrollY: 0,
      scrollMax: state.scrollMax ?? 0,
    }
  }
  if (name === 'quietWhenSettled') return { quiet: state.quiet ?? true }
  if (name === 'readViewport') return state.size
  if (name === 'resolvePoint')
    return state.points?.shift() ?? state.point ?? { x: 10, y: 20, describe: 'button "Go"' }
  if (name === 'focusField') return state.focus ?? { ok: true, password: false }
  if (name === 'readField') return state.field ?? { value: 'hello', length: 5, password: false }
  if (name === 'chooseOption') return state.option ?? { ok: true, label: 'Canada' }
  if (name === 'scrollToRef') return state.scrollTo ?? { x: 0, y: 120 }
  return null
}

const callOf = (code) => {
  const name = /atlasPageCall = "(.*?)"/.exec(code)?.[1] ?? ''
  const mark = '.apply(null, '
  const tail = code.slice(code.lastIndexOf(mark) + mark.length)
  const args = JSON.parse(tail.slice(0, tail.lastIndexOf(')')))
  return { name, args }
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
    items: [],
    afterItems: undefined,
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
  }
  const listenersOf = (name) => (state.handlers[name] ??= [])
  const contents = {
    isDestroyed: () => state.destroyed,
    getURL: () => state.url,
    getZoomFactor: () => state.zoom,
    isLoading: () => state.holdLoad,
    on: (name, handler) => {
      listenersOf(name).push(handler)
      if (name !== 'did-start-navigation') return
      queueMicrotask(() => handler({ isMainFrame: false, isSameDocument: false }))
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

export const signInItems = [
  { depth: 0, kind: 'heading', line: 'heading "Welcome back" [h1]' },
  { depth: 0, kind: 'landmark', line: 'navigation @e2' },
  { depth: 1, kind: 'control', line: 'link "Docs" @e3' },
  { depth: 1, kind: 'control', line: 'link "Pricing" @e4' },
  { depth: 0, kind: 'landmark', line: 'main @e5' },
  { depth: 1, kind: 'text', line: 'text: Atlas loads MCP servers from …' },
  { depth: 1, kind: 'control', line: 'textbox "Email" @e8 value="a@b.co" required' },
  { depth: 1, kind: 'control', line: 'checkbox "Remember me" @e9 unchecked' },
  { depth: 1, kind: 'control', line: 'button "Sign in" @e10 disabled' },
]

export const signInContents = (items = signInItems) => {
  const fake = fakeContents({ url: 'https://example.org/login' })
  fake.state.items = items
  fake.state.title = 'Sign in'
  return fake
}
