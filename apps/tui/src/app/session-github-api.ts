import type { ApiClient } from '@dltech/atlas-api-router'

import type { RepoTrackingWireEntry } from '@dltech/atlas-core'

export type GithubState = Awaited<ReturnType<ApiClient['github']['get']['query']>>
export type GithubDeviceCodes = Awaited<ReturnType<ApiClient['github']['beginConnect']['mutate']>>
export type GithubPollResult = Awaited<ReturnType<ApiClient['github']['pollConnect']['mutate']>>

export type SessionGithubApi = {
  githubState(): Promise<GithubState>
  beginGithubRedirect(): Promise<{ url: string }>
  beginGithubConnect(): Promise<GithubDeviceCodes>
  pollGithubConnect(input: { deviceCode: string }): Promise<GithubPollResult>
  repoTracking(repos: readonly string[]): Promise<readonly RepoTrackingWireEntry[]>
  dismissAppInstallNotice(repoFullName: string): Promise<void>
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
  repoTracking: async (repos) => {
    const reply = await args.guarded(() =>
      args.api.github.repoTracking.query({ repos: [...repos] }),
    )
    return reply.repos
  },
  dismissAppInstallNotice: async (repoFullName) => {
    await args.guarded(() => args.api.github.dismissAppInstallNotice.mutate({ repoFullName }))
  },
  disconnectGithub: async () => {
    await args.guarded(() => args.api.github.disconnect.mutate())
  },
})
