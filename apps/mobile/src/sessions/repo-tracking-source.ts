import { repoIdentityOf, type RepoTrackingWireEntry } from '@dltech/atlas-session-details'

export type RepoTrackingApi = {
  github: {
    repoTracking: {
      query(input: { repos: string[] }): Promise<{ repos: RepoTrackingWireEntry[] }>
    }
    dismissAppInstallNotice: {
      mutate(input: { repoFullName: string }): Promise<void>
    }
  }
}

const dismissedThisSession = new Set<string>()

export const resetDismissedPollingNoticesForTests = (): void => dismissedThisSession.clear()

export const repoSpanOf = (repos: readonly string[]): string[] =>
  [...new Set(repos.map((repo) => repoIdentityOf(repo)))]
    .filter((repo): repo is string => repo !== undefined)
    .sort()

export const fetchRepoTracking = async (args: {
  api: RepoTrackingApi
  repos: readonly string[]
}): Promise<RepoTrackingWireEntry[]> => {
  if (args.repos.length === 0) return []
  const answer = await args.api.github.repoTracking.query({ repos: [...args.repos] })
  return answer.repos
}

export const dismissAppInstallNotice = async (args: {
  api: RepoTrackingApi
  repoFullName: string
}): Promise<void> => {
  const key = repoSpanOf([args.repoFullName])[0]
  await args.api.github.dismissAppInstallNotice.mutate({ repoFullName: key ?? args.repoFullName })
  if (key !== undefined) dismissedThisSession.add(key)
}

export const withoutDismissed = (
  entries: readonly RepoTrackingWireEntry[],
): RepoTrackingWireEntry[] =>
  entries.map((entry) => {
    const key = repoIdentityOf(entry.repoFullName)
    return key !== undefined && dismissedThisSession.has(key)
      ? { ...entry, installUrl: undefined }
      : entry
  })
