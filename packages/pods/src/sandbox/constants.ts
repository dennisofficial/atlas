import { repoNameOfRemoteUrl } from '@dltech/atlas-core'

export const SANDBOX_HOME_PATH = '/atlas/home'
export const WORKSPACES_PATH = '/atlas/workspaces'
export const NO_REPO_WORKSPACE_PATH = `${WORKSPACES_PATH}/workspace`

export type RetryPolicy = { attempts: number; delayMs: number }

export const retrySleep = (
  policy: RetryPolicy & { signal?: AbortSignal | undefined },
): Promise<void> =>
  new Promise((resolve) => {
    const { signal } = policy
    if (signal?.aborted === true) return resolve()
    const finish = (): void => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, policy.delayMs)
    signal?.addEventListener('abort', finish, { once: true })
  })

export const githubCloneUrlOf = (repo: string): string => `https://github.com/${repo}.git`

export const workspaceDirectoryOf = (args: { remoteUrl: string | null }): string =>
  args.remoteUrl === null
    ? NO_REPO_WORKSPACE_PATH
    : `${WORKSPACES_PATH}/${repoNameOfRemoteUrl(args.remoteUrl)}`
