import type { SignInEntry } from '@dltech/atlas-client/transcript'

import type { SessionSend } from '../use-session-send'
import { useSignInBegin, type SignInBeginApi } from './use-sign-in-begin'
import { useSignInRetry } from './use-sign-in-retry'

export type SignInActions = {
  onRetrySignIn: (server: string) => void
  onBeginSignIn: (entry: SignInEntry) => void
}

export const useSignInActions = (args: {
  api: SignInBeginApi
  handleSend: SessionSend['handleSend']
}): SignInActions => ({
  onRetrySignIn: useSignInRetry(args.handleSend),
  onBeginSignIn: useSignInBegin(args.api),
})
