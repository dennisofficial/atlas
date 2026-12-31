import { mock } from 'bun:test'

export const exposed = {}
export const sent = []
export const acknowledgements = []
export const invoked = []
export const handlers = new Map()
export const fullScreen = { open: false }
export const views = []
export const poppedUp = []

export class FakeBaseWindow {
  constructor(options) {
    this.options = options
    this.handlers = {}
    this.destroyed = false
    this.contentView = {
      children: [],
      addChildView: (view) => this.contentView.children.push(view),
    }
  }

  on(name, handler) {
    this.handlers[name] = [...(this.handlers[name] ?? []), handler]
  }

  emit(name) {
    for (const handler of this.handlers[name] ?? []) handler()
  }

  isDestroyed() {
    return this.destroyed
  }
}

export class FakeView {
  constructor() {
    this.children = []
  }

  addChildView(view) {
    this.children.push(view)
  }

  setBounds() {}

  setVisible() {}

  setBackgroundBlur() {}

  setBorderRadius() {}
}

export class FakeWebContentsView extends FakeView {
  constructor(options) {
    super()
    views.push(this)
    this.options = options
    this.closes = 0
    this.destroyed = false
    this.handlers = {}
    this.loads = []
    this.webContents = {
      on: (name, handler) => {
        this.handlers[name] = handler
      },
      setWindowOpenHandler: (handler) => {
        this.openHandler = handler
      },
      getURL: () => '',
      getTitle: () => '',
      isDestroyed: () => this.destroyed,
      loadURL: (url) => {
        this.loads.push(url)
        return Promise.resolve()
      },
      close: () => {
        this.closes += 1
        this.destroyed = true
      },
      focus: () => undefined,
      navigationHistory: {
        canGoBack: () => false,
        canGoForward: () => false,
        getAllEntries: () => [],
        getActiveIndex: () => 0,
        goBack: () => undefined,
        goForward: () => undefined,
      },
    }
  }
}

mock.module('electron', () => ({
  BaseWindow: FakeBaseWindow,
  View: FakeView,
  WebContentsView: FakeWebContentsView,
  clipboard: { writeText: () => undefined },
  dialog: { showErrorBox: () => undefined },
  Menu: {
    buildFromTemplate: () => ({ popup: (args) => poppedUp.push(args) }),
  },
  shell: { openExternal: async () => undefined },
  contextBridge: {
    exposeInMainWorld: (key, value) => {
      exposed[key] = value
    },
  },
  ipcRenderer: {
    on: (channel, handler) => {
      handlers.set(channel, handler)
    },
    send: (channel, payload) => acknowledgements.push([channel, payload]),
    invoke: (channel, payload) => {
      invoked.push([channel, payload])
      return Promise.resolve(true)
    },
    sendSync: (channel) => {
      sent.push(channel)
      return fullScreen.open
    },
  },
}))
