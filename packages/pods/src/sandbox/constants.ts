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
