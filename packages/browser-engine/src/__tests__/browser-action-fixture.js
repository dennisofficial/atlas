export { axTree, signInAx } from './browser-action-fixture-ax.js'

import { signInAx } from './browser-action-fixture-ax.js'
import { cdpDefaultOf, emitNavigation } from './browser-action-fixture-cdp.js'

export const fakeCapture = () => {
  const state = { size: undefined, quality: undefined }
  const capture = async ({ width, height, quality }) => {
    state.size = { width, height }
    state.quality = quality
    return Buffer.from('jpeg-bytes')
  }
  return { capture, state }
}

const initialStateOf = ({ url, size }) => ({
  url,
  size,
  destroyed: false,
  inputs: [],
  typed: [],
  keys: [],
  deleted: 0,
  handlers: {},
  loads: [],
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
  capture: fakeCapture().capture,
  loadError: undefined,
  holdLoad: false,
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
  downloads: [],
})

const emit = ({ state, name, event }) => {
  for (const handler of [...(state.handlers[name] ?? [])]) handler(event)
}

const listen = ({ state, name, handler }) => {
  const list = (state.handlers[name] ??= [])
  list.push(handler)
  return () => {
    const index = list.indexOf(handler)
    if (index >= 0) list.splice(index, 1)
  }
}

const attachChildren = (state) => {
  for (const sessionId of state.childSessions ?? [])
    emitCdp({
      state,
      method: 'Target.attachedToTarget',
      params: { sessionId, targetInfo: { type: 'iframe', targetId: sessionId } },
      sessionId: '',
    })
}

const sendOf =
  (state) =>
  async ({ method, params, sessionId }) => {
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
  }

const moveThroughHistory = ({ state, step, allowed }) => {
  if (allowed !== true) return false
  state.history.push(step)
  queueMicrotask(() => emitNavigation(state))
  return true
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

const pageFor = (state) => ({
  url: () => state.url,
  isDestroyed: () => state.destroyed,
  onDestroyed: (handler) => {
    listen({ state, name: 'destroyed', handler })
  },
  attach: () => {
    if (state.attached) return
    state.attachCalls += 1
    state.attached = true
    queueMicrotask(() => attachChildren(state))
  },
  detach: () => {
    if (!state.attached) return
    state.detachCalls += 1
    state.attached = false
    emit({ state, name: 'detach' })
  },
  send: sendOf(state),
  onMessage: (handler) => listen({ state, name: 'message', handler }),
  onDetach: (handler) => listen({ state, name: 'detach', handler }),
  evaluate: async (code) => {
    state.worldCodes.push(code)
    const call = callOf(code)
    state.worldCalls.push(call)
    return state.world === undefined ? worldDefault(state, call) : state.world(call)
  },
  sendMouse: (event) => {
    state.inputs.push(event)
    if (state.navigateOn !== 'main' || event.type !== 'mouseUp') return
    emit({ state, name: 'navigationStart', event: { isMainFrame: true, isSameDocument: false } })
  },
  deleteSelection: () => {
    state.deleted += 1
  },
  capture: (options) => state.capture(options),
  load: (url) => {
    state.loads.push(url)
    if (state.loadError !== undefined) return Promise.reject(new Error(state.loadError))
    if (state.holdLoad) return new Promise(() => undefined)
    state.url = url
    return Promise.resolve()
  },
  stop: () => undefined,
  reload: () => {
    state.history.push('reload')
    queueMicrotask(() => emitNavigation(state))
  },
  goBack: async () => moveThroughHistory({ state, step: 'back', allowed: state.canGoBack }),
  goForward: async () =>
    moveThroughHistory({ state, step: 'forward', allowed: state.canGoForward }),
  isLoading: () => state.holdLoad,
  onNavigationStart: (handler) => {
    queueMicrotask(() => handler({ isMainFrame: false, isSameDocument: false }))
    return listen({ state, name: 'navigationStart', handler })
  },
  onLoadStop: (handler) => listen({ state, name: 'loadStop', handler }),
  downloads: () => [...state.downloads],
})

export const fakePage = ({
  url = 'https://example.com/dashboard?secret=1',
  size = { width: 800, height: 600 },
} = {}) => {
  const state = initialStateOf({ url, size })
  return { page: pageFor(state), state }
}

export const emitCdp = ({ state, method, params = {}, sessionId }) =>
  emit({ state, name: 'message', event: { method, params, sessionId } })

export const navigateNow = ({ state }) =>
  emit({
    state,
    name: 'navigationStart',
    event: { url: state.url, isSameDocument: false, isMainFrame: true },
  })

export const inputTypesOf = (state) => state.inputs.map((event) => event.type)

export const pointerOf = () => {
  const moves = []
  const pointer = (event) => moves.push(event)
  pointer.moves = moves
  return pointer
}

export const signInPage = () => {
  const fake = fakePage({ url: 'https://example.org/login' })
  fake.state.ax = signInAx()
  fake.state.title = 'Sign in'
  return fake
}

export const methodCallsOf = (state, method) =>
  state.cdpCalls.filter((call) => call.method === method)
