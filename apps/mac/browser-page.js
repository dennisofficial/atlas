import { asAgentKey, asAgentPointer } from './browser-agent-input.js'
import { downloadsOf } from './browser-downloads.js'
import { pageScaleOf } from './pane-emulation.js'
import { isShownWithoutFinish } from './pane-load.js'

const CDP_VERSION = '1.3'

const ISOLATED_WORLD_ID = 1077

const KEEP_HIDDEN = Object.freeze({ stayHidden: true, stayAwake: true })

const pages = new WeakMap()

const listen = ({ emitter, name, listener }) => {
  emitter.on(name, listener)
  return () => {
    try {
      emitter.removeListener(name, listener)
    } catch {
      return
    }
  }
}

const commandOf = ({ contents, method, params, sessionId }) => {
  const send = () =>
    sessionId === undefined
      ? contents.debugger.sendCommand(method, params)
      : contents.debugger.sendCommand(method, params, sessionId)
  if (method === 'Input.dispatchMouseEvent') return asAgentPointer({ contents, send })
  if (method === 'Input.dispatchKeyEvent') return asAgentKey({ contents, key: params.key, send })
  return send()
}

const wheelDeltaOf = ({ delta, scale }) => (delta === 0 ? 0 : -delta) * scale

const mouseOf = ({ contents, event }) => {
  const { type, x, y, deltaX, deltaY, ...rest } = event
  const scale = pageScaleOf(contents)
  const wheel =
    type === 'mouseWheel'
      ? {
          deltaX: wheelDeltaOf({ delta: deltaX, scale }),
          deltaY: wheelDeltaOf({ delta: deltaY, scale }),
          canScroll: true,
        }
      : {}
  return asAgentPointer({
    contents,
    send: () =>
      contents.sendInputEvent({
        type,
        x: Math.round(x * scale),
        y: Math.round(y * scale),
        ...rest,
        ...wheel,
      }),
  })
}

const jpegOf = ({ image, width, height, quality }) => {
  if (image === undefined || image === null || image.isEmpty?.() === true) return undefined
  const size = image.getSize()
  if (size.width <= 0) return undefined
  const scaled =
    size.width === width && size.height === height ? image : image.resize({ width, height })
  return scaled.toJPEG(quality)
}

const loadOf = async ({ contents, url }) => {
  let committed = false
  const unsubscribe = listen({
    emitter: contents,
    name: 'did-navigate',
    listener: () => {
      committed = true
    },
  })
  try {
    await contents.loadURL(url)
  } catch (error) {
    if (!isShownWithoutFinish({ error, committed })) throw error
  } finally {
    unsubscribe()
  }
}

const navigationOf = ({ details, url, isInPlace, isMainFrame }) => ({
  url: details?.url ?? url,
  isMainFrame:
    (typeof details?.isMainFrame === 'boolean' ? details.isMainFrame : isMainFrame) !== false,
  isSameDocument:
    (typeof details?.isSameDocument === 'boolean' ? details.isSameDocument : isInPlace) === true,
})

const movedOf = ({ history, can, go }) => {
  if (history === undefined || history[can]() !== true) return false
  history[go]()
  return true
}

const createPage = (contents) => ({
  url: () => contents.getURL(),
  isDestroyed: () => contents.isDestroyed(),
  onDestroyed: (handler) => {
    contents.once?.('destroyed', handler)
  },
  attach: () => {
    if (contents.debugger.isAttached() !== true) contents.debugger.attach(CDP_VERSION)
  },
  detach: () => {
    if (contents.debugger.isAttached() === true) contents.debugger.detach()
  },
  send: ({ method, params, sessionId }) => commandOf({ contents, method, params, sessionId }),
  onMessage: (handler) =>
    listen({
      emitter: contents.debugger,
      name: 'message',
      listener: (_event, method, params, sessionId) => handler({ method, params, sessionId }),
    }),
  onDetach: (handler) =>
    listen({ emitter: contents.debugger, name: 'detach', listener: () => handler() }),
  evaluate: (code) =>
    typeof contents.executeJavaScriptInIsolatedWorld === 'function'
      ? contents.executeJavaScriptInIsolatedWorld(ISOLATED_WORLD_ID, [{ code }])
      : contents.executeJavaScript(code, true),
  sendMouse: (event) => mouseOf({ contents, event }),
  deleteSelection: () => {
    if (typeof contents.delete === 'function') contents.delete()
  },
  capture: async ({ keepHidden, width, height, quality }) => {
    const image = await (keepHidden
      ? contents.capturePage(undefined, KEEP_HIDDEN)
      : contents.capturePage())
    return jpegOf({ image, width, height, quality })
  },
  load: (url) => loadOf({ contents, url }),
  stop: () => contents.stop(),
  reload: () => contents.reload(),
  goBack: () => movedOf({ history: contents.navigationHistory, can: 'canGoBack', go: 'goBack' }),
  goForward: () =>
    movedOf({ history: contents.navigationHistory, can: 'canGoForward', go: 'goForward' }),
  isLoading: () => contents.isLoading?.() !== false,
  onNavigationStart: (handler) =>
    listen({
      emitter: contents,
      name: 'did-start-navigation',
      listener: (details, url, isInPlace, isMainFrame) =>
        handler(navigationOf({ details, url, isInPlace, isMainFrame })),
    }),
  onLoadStop: (handler) =>
    listen({ emitter: contents, name: 'did-stop-loading', listener: () => handler() }),
  downloads: () => downloadsOf(contents.session),
})

export const pageOf = (contents) => {
  if (contents === undefined || contents === null) return undefined
  const known = pages.get(contents)
  if (known !== undefined) return known
  const page = createPage(contents)
  pages.set(contents, page)
  return page
}
