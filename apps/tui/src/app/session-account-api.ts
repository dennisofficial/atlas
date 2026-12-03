import type { ApiClient } from '@dltech/atlas-api-router'

export type AccountRow = Awaited<ReturnType<ApiClient['accounts']['list']['query']>>[number]
export type AccountCreateInput = Parameters<ApiClient['accounts']['create']['mutate']>[0]
export type SetActiveAccountInput = Parameters<ApiClient['accounts']['setActive']['mutate']>[0]
export type ActiveAccountInput = Parameters<ApiClient['accounts']['active']['query']>[0]
export type ActiveAccount = Awaited<ReturnType<ApiClient['accounts']['active']['query']>>
export type ProviderSignInBeginInput = Parameters<ApiClient['providerSignIn']['begin']['mutate']>[0]
export type ProviderSignInCompleteInput = Parameters<
  ApiClient['providerSignIn']['complete']['mutate']
>[0]
export type ProviderSignInPollInput = Parameters<ApiClient['providerSignIn']['poll']['mutate']>[0]
export type ProviderSignInBegin = Awaited<
  ReturnType<ApiClient['providerSignIn']['begin']['mutate']>
>
export type ProviderSignInPoll = Awaited<ReturnType<ApiClient['providerSignIn']['poll']['mutate']>>

export type SessionAccountApi = {
  accounts(): Promise<readonly AccountRow[]>
  activeAccount(input: ActiveAccountInput): Promise<ActiveAccount>
  createAccount(input: AccountCreateInput): Promise<AccountRow>
  setActiveAccount(input: SetActiveAccountInput): Promise<void>
  removeAccount(input: { accountId: string }): Promise<void>
  beginProviderSignIn(input: ProviderSignInBeginInput): Promise<ProviderSignInBegin>
  completeProviderSignIn(input: ProviderSignInCompleteInput): Promise<AccountRow>
  pollProviderSignIn(input: ProviderSignInPollInput): Promise<ProviderSignInPoll>
}

export const sessionAccountApiOf = (args: {
  api: ApiClient
  guarded: <T>(run: () => Promise<T>) => Promise<T>
}): SessionAccountApi => ({
  accounts: () => args.guarded(() => args.api.accounts.list.query()),
  activeAccount: (input) => args.guarded(() => args.api.accounts.active.query(input)),
  createAccount: (input) => args.guarded(() => args.api.accounts.create.mutate(input)),
  setActiveAccount: async (input) => {
    await args.guarded(() => args.api.accounts.setActive.mutate(input))
  },
  removeAccount: async (input) => {
    await args.guarded(() => args.api.accounts.remove.mutate(input))
  },
  beginProviderSignIn: (input) => args.guarded(() => args.api.providerSignIn.begin.mutate(input)),
  completeProviderSignIn: (input) =>
    args.guarded(() => args.api.providerSignIn.complete.mutate(input)),
  pollProviderSignIn: (input) => args.guarded(() => args.api.providerSignIn.poll.mutate(input)),
})
