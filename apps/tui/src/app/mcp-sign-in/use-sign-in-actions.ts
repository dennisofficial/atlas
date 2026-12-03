import type { SignInEntry } from '@dltech/atlas-client/transcript'

import { useSignInBegin, type SignInBeginApi } from './use-sign-in-begin'

export type SignInActions = {
  onBeginSignIn: (entry: SignInEntry) => void
}

export const useSignInActions = (args: { api: SignInBeginApi }): SignInActions => ({
  onBeginSignIn: useSignInBegin(args.api),
})
