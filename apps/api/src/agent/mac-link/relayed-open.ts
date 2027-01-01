import type { MacHostFrame } from '@dltech/atlas-protocol/mac-link'

import type { MacLinkRelay } from './relay'

export type OpenFrame = Extract<MacHostFrame, { type: 'open' }>

export const SESSION_ON_ANOTHER_MAC = 'this session is on another Mac'

export const SESSION_MAC_UNREADABLE = 'could not read which Mac holds this session'

export const relayedOpenTarget = async ({
  userId,
  frame,
  relay,
  held,
}: {
  userId: string
  frame: OpenFrame
  relay: MacLinkRelay
  held: () => readonly { deviceId: string }[]
}): Promise<{ deviceId: string | undefined } | { refused: string }> => {
  const { transport } = frame.server
  const bound =
    transport.kind === 'browser'
      ? await relay.binding({ userId, sessionId: transport.sessionId })
      : undefined
  const local = held()
  if (bound !== undefined) {
    return local.some((holder) => holder.deviceId === bound.deviceId)
      ? { deviceId: bound.deviceId }
      : { refused: SESSION_ON_ANOTHER_MAC }
  }
  if (local.length === 1) return { deviceId: local[0]?.deviceId }
  return { deviceId: await relay.legacyDeviceId(userId) }
}
