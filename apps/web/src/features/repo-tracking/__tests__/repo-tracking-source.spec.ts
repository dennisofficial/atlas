import { mock } from 'bun:test'

type DismissInput = { repoFullName: string }

let dismissReply: (input: DismissInput) => Promise<void> = async () => {}

const realApiClient = { ...(await import('@/lib/api-client')) }

mock.module('@/lib/api-client', () => ({
  cloudCall: <T>(promise: Promise<T>): Promise<T> => promise,
  api: {
    github: {
      dismissAppInstallNotice: {
        mutate: (input: DismissInput) => dismissReply(input),
      },
    },
  },
}))

const { afterAll, afterEach, describe, expect, it } = await import('bun:test')
const { QueryClient } = await import('@tanstack/react-query')
const { ERepoTracking, pollingNoticeOf, repoIdentityOf, repoTrackingIndexOf } = await import(
  '@dltech/atlas-core'
)
const { reconcileCachedAccount } = await import('@/lib/cloud-cache')
const { SESSION_QUERY_KEY } = await import('@/lib/cloud-keys')
const { dismissAppInstallNotice, REPO_TRACKING_KEY } = await import('../repo-tracking-source')

type Entry = { repoFullName: string; tracking: ERepoTracking; installUrl?: string }

const INSTALL_URL = 'https://github.com/apps/atlas-by-dl/installations/new'

const polled = (repoFullName: string): Entry => ({
  repoFullName,
  tracking: ERepoTracking.Polled,
  installUrl: INSTALL_URL,
})

const clientWith = (): QueryClient =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

const dataOf = (client: QueryClient, key: readonly unknown[]): Entry[] =>
  client.getQueryData<Entry[]>(key) ?? []

const entryOf = (entries: readonly Entry[], repo: string): Entry | undefined =>
  entries.find((entry) => repoIdentityOf(entry.repoFullName) === repoIdentityOf(repo))

const broadKey = [REPO_TRACKING_KEY, ['compai/a', 'compai/b']] as const
const narrowKey = [REPO_TRACKING_KEY, ['compai/a']] as const

const seeded = (): QueryClient => {
  const client = clientWith()
  client.setQueryData([...broadKey], [polled('compai/a'), polled('compai/b')])
  client.setQueryData([...narrowKey], [polled('compai/a')])
  return client
}

afterEach(() => {
  dismissReply = async () => {}
})

afterAll(() => {
  mock.module('@/lib/api-client', () => realApiClient)
})

describe('dismissAppInstallNotice', () => {
  it('drops the install url for the dismissed repo from every tracking query at once', async () => {
    const client = seeded()

    await dismissAppInstallNotice({ queryClient: client, repoFullName: 'compai/a' })

    expect(entryOf(dataOf(client, broadKey), 'compai/a')?.installUrl).toBeUndefined()
    expect(entryOf(dataOf(client, narrowKey), 'compai/a')?.installUrl).toBeUndefined()
    expect(entryOf(dataOf(client, broadKey), 'compai/b')?.installUrl).toBe(INSTALL_URL)
  })

  it('refetches the tracking queries the dismissal touched', async () => {
    const client = seeded()

    await dismissAppInstallNotice({ queryClient: client, repoFullName: 'compai/a' })

    expect(client.getQueryState([...broadKey])?.isInvalidated).toBe(true)
    expect(client.getQueryState([...narrowKey])?.isInvalidated).toBe(true)
  })

  it('surfaces the next polled repo of the project as the notice', async () => {
    const client = seeded()

    await dismissAppInstallNotice({ queryClient: client, repoFullName: 'compai/a' })

    const tracking = repoTrackingIndexOf(dataOf(client, broadKey))
    expect(pollingNoticeOf({ repos: ['compai/a', 'compai/b'], tracking })).toEqual({
      repoFullName: 'compai/b',
      installUrl: INSTALL_URL,
    })
  })

  it('rolls back only the dismissed repo when the call fails', async () => {
    const client = seeded()
    client.setQueryData(
      [...broadKey],
      [polled('compai/a'), { repoFullName: 'compai/b', tracking: ERepoTracking.Polled }],
    )
    dismissReply = async () => {
      throw new Error('offline')
    }

    await expect(
      dismissAppInstallNotice({ queryClient: client, repoFullName: 'compai/a' }),
    ).rejects.toThrow('offline')

    expect(entryOf(dataOf(client, broadKey), 'compai/a')?.installUrl).toBe(INSTALL_URL)
    expect(entryOf(dataOf(client, broadKey), 'compai/b')?.installUrl).toBeUndefined()
  })

  it('does not let a tracking query already in flight restore the notice', async () => {
    const client = clientWith()
    let answer: (entries: Entry[]) => void = () => {}
    const asked = client
      .fetchQuery({
        queryKey: [...narrowKey],
        queryFn: () =>
          new Promise<Entry[]>((resolve) => {
            answer = resolve
          }),
      })
      .catch(() => undefined)

    await dismissAppInstallNotice({ queryClient: client, repoFullName: 'compai/a' })
    answer([polled('compai/a')])
    await asked
    await Promise.resolve()

    expect(dataOf(client, narrowKey).filter((entry) => entry.installUrl !== undefined)).toEqual([])
  })

  it('leaves the tracking queries of another signed-in account out of the cache', () => {
    const client = seeded()
    client.setQueryData([SESSION_QUERY_KEY], {
      value: { name: 'A', email: 'a@example.com', image: null, active: true, userId: 'u1' },
    })

    reconcileCachedAccount({
      client,
      access: { name: 'B', email: 'b@example.com', image: null, active: true, userId: 'u2' },
    })

    expect(client.getQueryData([...broadKey])).toBeUndefined()
    expect(client.getQueryData([...narrowKey])).toBeUndefined()
  })
})
