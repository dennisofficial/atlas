import { desktopBridgeOf, watchDesktopBridge } from './desktop-bridge'
import { parseDesktopShortcut, type DesktopShortcut } from './desktop-shortcut'

export type DesktopQuitRequest = { requestId: number }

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

export function watchDesktopControls(args: {
  host: object
  onShortcut: (shortcut: DesktopShortcut) => void
  onQuitRequest: (request: DesktopQuitRequest) => void
}): () => void {
  const bridge = desktopBridgeOf(args.host)
  const stopShortcuts = watchDesktopBridge({
    bridge,
    event: 'onShortcut',
    onReport: (raw) => {
      const shortcut = parseDesktopShortcut(raw)
      if (shortcut !== null) args.onShortcut(shortcut)
    },
  })
  const stopQuit = watchDesktopBridge({
    bridge,
    event: 'onQuitRequest',
    onReport: (raw) => {
      const requestId = requestIdOf(raw)
      if (requestId !== null) args.onQuitRequest({ requestId })
    },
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
  const bridge = desktopBridgeOf(args.host)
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
  const bridge = desktopBridgeOf(host)
  const focus = invokeOf({ bridge, name: 'focusHost' })
  if (bridge === null || focus === null) return false
  try {
    return (await focus.call(bridge)) === true
  } catch {
    return false
  }
}
