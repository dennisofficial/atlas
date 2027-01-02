import type { BrowserPageCommand, BrowserPageMessage } from '@dltech/atlas-browser-engine'

import type { CdpClient, CdpEvent } from './cdp-client'
import { attachTarget, subscribe } from './page-tracker'

export const engineSessionOf = (args: { client: CdpClient; targetId: string }) => {
  const { client, targetId } = args
  const messages = new Set<(message: BrowserPageMessage) => void>()
  const detaches = new Set<() => void>()
  const owned = new Set<string>()
  let root: string | undefined
  let attaching: Promise<string> | undefined

  const detached = (): void => {
    if (root === undefined) return
    root = undefined
    attaching = undefined
    owned.clear()
    for (const handler of [...detaches]) handler()
  }

  const handleEvent = ({ method, params, sessionId }: CdpEvent): void => {
    const child = typeof params.sessionId === 'string' ? params.sessionId : undefined
    if (sessionId === undefined || !owned.has(sessionId)) {
      if (method === 'Target.detachedFromTarget' && child === root) detached()
      return
    }
    if (method === 'Target.attachedToTarget' && child !== undefined) owned.add(child)
    if (method === 'Target.detachedFromTarget' && child !== undefined) owned.delete(child)
    const message = { method, params, sessionId: sessionId === root ? undefined : sessionId }
    for (const handler of [...messages]) handler(message)
  }

  const stopListening = client.listen(handleEvent)

  const attach = (): Promise<string> => {
    attaching ??= attachTarget({ client, targetId }).then(
      (sessionId) => {
        root = sessionId
        owned.add(sessionId)
        return sessionId
      },
      (error: unknown) => {
        attaching = undefined
        throw error
      },
    )
    return attaching
  }

  return {
    attach: (): void => {
      attach().catch(() => undefined)
    },
    send: async ({ method, params, sessionId }: BrowserPageCommand): Promise<unknown> => {
      const own = await attach()
      return client.send({ method, params, sessionId: sessionId ?? own })
    },
    onMessage: (handler: (message: BrowserPageMessage) => void) => subscribe(messages, handler),
    onDetach: (handler: () => void) => subscribe(detaches, handler),
    dispose: (): void => {
      detached()
      stopListening()
      messages.clear()
      detaches.clear()
    },
  }
}
