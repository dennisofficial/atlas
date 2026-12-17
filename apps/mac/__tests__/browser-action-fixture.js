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

export const fakeContents = ({
  url = 'https://example.com/dashboard?secret=1',
  zoom = 1,
  size = { width: 800, height: 600 },
  inspect = { text: '', targets: [] },
} = {}) => {
  const state = {
    url,
    zoom,
    size,
    inspect,
    destroyed: false,
    inputs: [],
    focused: 0,
    typed: [],
    handlers: {},
    loads: [],
    scripts: [],
    capture: async () => fakeImage().image,
    loadError: undefined,
    holdLoad: false,
    execute: undefined,
  }
  const contents = {
    isDestroyed: () => state.destroyed,
    getURL: () => state.url,
    getZoomFactor: () => state.zoom,
    on: (name, handler) => {
      state.handlers[name] = handler
    },
    removeListener: (name, handler) => {
      if (state.handlers[name] === handler) delete state.handlers[name]
    },
    sendInputEvent: (event) => {
      state.inputs.push(event)
    },
    focus: () => {
      state.focused += 1
    },
    insertText: (text) => {
      state.typed.push(text)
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
      if (script.startsWith('({ width: window.innerWidth')) return Promise.resolve(state.size)
      return Promise.resolve(state.inspect)
    },
  }
  return { contents, state }
}

export const navigateNow = ({ state }) => {
  state.handlers['did-start-navigation']?.({}, state.url, false, true)
}

export const inputTypesOf = (state) => state.inputs.map((event) => event.type)

export const pointerOf = () => {
  const moves = []
  const pointer = (event) => moves.push(event)
  pointer.moves = moves
  return pointer
}
