import { contextPathOf } from '@dltech/atlas-core'

import { ownsSessionFileLinks } from '../links/session-file-link-owner'

export const contextImagePathOf = (args: {
  source: string
  sessionId: string | undefined
  senderSessionId: string | null | undefined
  captured: boolean
}): { sessionId: string; path: string } | undefined => {
  if (args.captured || args.sessionId === undefined) return undefined
  if (
    !ownsSessionFileLinks({
      senderSessionId: args.senderSessionId,
      sessionId: args.sessionId,
    })
  )
    return undefined
  const path = contextPathOf({ path: args.source, sessionId: args.sessionId })
  return path === undefined ? undefined : { sessionId: args.sessionId, path }
}
