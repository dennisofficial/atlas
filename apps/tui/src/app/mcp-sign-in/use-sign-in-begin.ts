import { useCallback } from 'react'

import {
  beginCardSignIn,
  cardSurfaceOf,
  type CardBeginAnswer,
  type ECardSurface,
} from '@dltech/atlas-client/browser-return'
import type { LoopbackCopy } from '@dltech/atlas-client/loopback'
import type { SignInEntry } from '@dltech/atlas-client/transcript'
import { EReturnSurface } from '@dltech/atlas-core'

import { openBrowserReturn, type OpenBrowserReturn } from '../browser-return/open'
import { createUrlOpener } from '../open-url'

export type SignInBeginApi = {
  mcpOauthBeginForSession(input: {
    sessionId: string
    server: string
    surface: ECardSurface
  }): Promise<CardBeginAnswer>
}

export const signInCopyOf = (server: string): LoopbackCopy => ({
  connected: `Signed in to ${server}`,
  failed: (reason) =>
    reason === undefined
      ? `Could not sign in to ${server}`
      : `Could not sign in to ${server}: ${reason}`,
})

export const beginSignIn = (args: {
  api: SignInBeginApi
  entry: Pick<SignInEntry, 'key' | 'sessionId' | 'subject' | 'title'>
  open: (opened: OpenBrowserReturn) => void
  launch: (url: string) => void
}): Promise<void> =>
  beginCardSignIn({
    key: args.entry.key,
    begin: () =>
      args.api.mcpOauthBeginForSession({
        sessionId: args.entry.sessionId,
        server: args.entry.subject,
        surface: cardSurfaceOf(EReturnSurface.Tui),
      }),
    open: (url) => args.open({ url, open: args.launch, copy: signInCopyOf(args.entry.title) }),
  })

export const useSignInBegin = (api: SignInBeginApi): ((entry: SignInEntry) => void) =>
  useCallback(
    (entry: SignInEntry) => {
      const launch = createUrlOpener()
      void beginSignIn({
        api,
        entry,
        open: openBrowserReturn,
        launch: (url) => void launch(url),
      })
    },
    [api],
  )
