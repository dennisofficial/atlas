export { axTree, fakeImage, signInAx } from './browser-action-fixture-ax.js'

import { signInAx } from './browser-action-fixture-ax.js'
import { cdpDefaultOf } from './browser-action-fixture-cdp.js'
import { emitNavigation } from './browser-action-fixture-cdp.js'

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
    keys: [],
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
      if (method === 'Input.insertText') state.typed.push(params.text)
      if (method === 'Input.dispatchKeyEvent') {
        const { type, key, modifiers, text } = params
        state.keys.push({ type, key, modifiers, ...(text === undefined ? {} : { text }) })
      }
      if (state.cdp !== undefined) {
        const answer = state.cdp(call)
        if (answer instanceof Error) throw answer
        return answer
      }
      return cdpDefaultOf(state)(call)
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
  if (name === 'atlasStamp') return state.stamp ?? { url: state.url, mutations: 0, nodes: 10 }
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
