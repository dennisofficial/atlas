import type { ApiClient } from '@dltech/atlas-api-router'

export type GithubState = Awaited<ReturnType<ApiClient['github']['get']['query']>>
export type GithubDeviceCodes = Awaited<ReturnType<ApiClient['github']['beginConnect']['mutate']>>
export type GithubPollResult = Awaited<ReturnType<ApiClient['github']['pollConnect']['mutate']>>

export type SessionGithubApi = {
  githubState(): Promise<GithubState>
  beginGithubRedirect(): Promise<{ url: string }>
  beginGithubConnect(): Promise<GithubDeviceCodes>
  pollGithubConnect(input: { deviceCode: string }): Promise<GithubPollResult>
  disconnectGithub(): Promise<void>
}

export const sessionGithubApiOf = (args: {
  api: ApiClient
  guarded: <T>(run: () => Promise<T>) => Promise<T>
}): SessionGithubApi => ({
  githubState: () => args.guarded(() => args.api.github.get.query()),
  beginGithubRedirect: () => args.guarded(() => args.api.github.beginRedirect.mutate()),
  beginGithubConnect: () => args.guarded(() => args.api.github.beginConnect.mutate()),
  pollGithubConnect: (input) => args.guarded(() => args.api.github.pollConnect.mutate(input)),
  disconnectGithub: async () => {
    await args.guarded(() => args.api.github.disconnect.mutate())
  },
})
