export type DesktopReportListener = (report: unknown) => unknown

const feeds = new WeakMap<object, Map<string, Set<DesktopReportListener>>>()

export const desktopBridgeOf = (host: object): object | null => {
  const bridge: unknown = Reflect.get(host, 'atlasDesktop')
  return typeof bridge === 'object' && bridge !== null ? bridge : null
}

const openedFeedOf = (args: {
  bridge: object
  event: string
}): Set<DesktopReportListener> | undefined => {
  const { bridge, event } = args
  const opened = feeds.get(bridge) ?? new Map<string, Set<DesktopReportListener>>()
  feeds.set(bridge, opened)
  const known = opened.get(event)
  if (known !== undefined) return known
  const register: unknown = Reflect.get(bridge, event)
  if (typeof register !== 'function') return undefined
  const listeners = new Set<DesktopReportListener>()
  opened.set(event, listeners)
  register.call(bridge, (report: unknown) =>
    [...listeners].some((listener) => listener(report) === true),
  )
  return listeners
}

// A listener handed to the preload can never be taken back: contextBridge passes a new proxy of the
// function on every call, so the preload's off calls match nothing. The page therefore registers
// once per event and adds and removes its own listeners here.
// https://www.electronjs.org/docs/latest/api/context-bridge#parameter--error--return-type-support
export function watchDesktopBridge(args: {
  bridge: object | null
  event: string
  onReport: DesktopReportListener
}): () => void {
  const { bridge, event, onReport } = args
  const feed = bridge === null ? undefined : openedFeedOf({ bridge, event })
  if (feed === undefined) return () => undefined
  const listener: DesktopReportListener = (report) => onReport(report)
  feed.add(listener)
  return () => void feed.delete(listener)
}
