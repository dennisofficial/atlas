import {
  beginCardSignIn,
  cardSurfaceOf,
  type CardBeginAnswer,
  type ECardSurface,
} from '@dltech/atlas-client/browser-return'
import { EReturnSurface } from '@dltech/atlas-core'

import { openBrowserReturn } from '../../browser-return'
import type { SignInRow } from '../row-types'

export type SignInBeginApi = {
  mcpOauth: {
    beginForSession: {
      mutate: (input: {
        sessionId: string
        server: string
        surface: ECardSurface
      }) => Promise<CardBeginAnswer>
    }
  }
}

export const beginSignIn = (args: {
  api: SignInBeginApi | undefined
  row: Pick<SignInRow, 'id' | 'sessionId' | 'subject'>
}): Promise<void> =>
  beginCardSignIn({
    key: args.row.id,
    begin: async () => {
      if (args.api === undefined) throw new Error('Not signed in')
      return args.api.mcpOauth.beginForSession.mutate({
        sessionId: args.row.sessionId,
        server: args.row.subject,
        surface: cardSurfaceOf(EReturnSurface.Ios),
      })
    },
    open: (url) => openBrowserReturn({ url }),
  })
