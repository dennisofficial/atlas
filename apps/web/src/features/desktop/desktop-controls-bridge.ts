import { parseDesktopShortcut, type DesktopShortcut } from './desktop-shortcut'

export type DesktopQuitRequest = { requestId: number }

type BridgeListener = (raw: unknown) => void
type BridgeCall = (listener: BridgeListener) => void

const bridgeOf = (host: object): object | null => {
  const bridge: unknown = Reflect.get(host, 'atlasDesktop')
  return typeof bridge === 'object' && bridge !== null ? bridge : null
}

const callOf = (args: { bridge: object | null; name: string }): BridgeCall | null => {
  const { bridge, name } = args
  if (bridge === null) return null
  const value = Reflect.get(bridge, name)
  return typeof value === 'function' ? (value as BridgeCall) : null
}

const invokeOf = (args: {
  bridge: object | null
  name: string
}): ((payload?: unknown) => unknown) | null => {
  const { bridge, name } = args
  if (bridge === null) return null
  const value = Reflect.get(bridge, name)
  return typeof value === 'function' ? (value as (payload?: unknown) => unknown) : null
}

const requestIdOf = (raw: unknown): number | null => {
  if (typeof raw !== 'object' || raw === null) return null
  const requestId: unknown = Reflect.get(raw, 'requestId')
  return typeof requestId === 'number' && Number.isInteger(requestId) && requestId >= 0
    ? requestId
    : null
}

function watch<T>(args: {
  host: object
  on: string
  off: string
  parse: (raw: unknown) => T | null
  onReport: (report: T) => void
}): () => void {
  const bridge = bridgeOf(args.host)
  const on = callOf({ bridge, name: args.on })
  const off = callOf({ bridge, name: args.off })
  if (bridge === null || on === null) return () => undefined
  const listener: BridgeListener = (raw) => {
    const report = args.parse(raw)
    if (report !== null) args.onReport(report)
  }
  on.call(bridge, listener)
  return () => {
    off?.call(bridge, listener)
  }
}

export function watchDesktopControls(args: {
  host: object
  onShortcut: (shortcut: DesktopShortcut) => void
  onQuitRequest: (request: DesktopQuitRequest) => void
}): () => void {
  const stopShortcuts = watch({
    host: args.host,
    on: 'onShortcut',
    off: 'offShortcut',
    parse: parseDesktopShortcut,
    onReport: args.onShortcut,
  })
  const stopQuit = watch({
    host: args.host,
    on: 'onQuitRequest',
    off: 'offQuitRequest',
    parse: (raw) => {
      const requestId = requestIdOf(raw)
      return requestId === null ? null : { requestId }
    },
    onReport: args.onQuitRequest,
  })
  return () => {
    stopShortcuts()
    stopQuit()
  }
}

export async function answerDesktopQuit(args: {
  host: object
  requestId: number
  approved: boolean
}): Promise<boolean> {
  const bridge = bridgeOf(args.host)
  const answer = invokeOf({ bridge, name: 'answerQuit' })
  if (bridge === null || answer === null) return false
  try {
    return (
      (await answer.call(bridge, { requestId: args.requestId, approved: args.approved })) === true
    )
  } catch {
    return false
  }
}

export async function focusDesktopHost(host: object): Promise<boolean> {
  const bridge = bridgeOf(host)
  const focus = invokeOf({ bridge, name: 'focusHost' })
  if (bridge === null || focus === null) return false
  try {
    return (await focus.call(bridge)) === true
  } catch {
    return false
  }
}
