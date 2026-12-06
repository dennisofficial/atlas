import {
  loadingThreads,
  threadRows,
  withThreads,
  type ThreadListing,
  type ThreadsState,
} from '../threads-model'

export const AT = '2026-08-25T12:00:00.000Z'

export const NOW = new Date(AT).getTime()

export const listing = (args: {
  id: string
  title?: string
  minutesAgo?: number
}): ThreadListing => ({
  id: args.id,
  updatedAt: new Date(NOW - (args.minutesAgo ?? 0) * 60_000).toISOString(),
  ...(args.title === undefined ? {} : { title: args.title }),
})

export const SPAWNED = { spawnedBy: 'thread-a', type: 'explore' }

export const THREE: readonly ThreadListing[] = [
  listing({ id: 'thread-a', title: 'the auth overlay', minutesAgo: 2 }),
  listing({ id: 'thread-b', minutesAgo: 90 }),
  listing({ id: 'thread-c', title: 'shell teardown', minutesAgo: 4000 }),
]

export const opened = (
  args: { threads?: readonly ThreadListing[]; active?: string } = {},
): ThreadsState =>
  withThreads({
    state: loadingThreads({ now: NOW }),
    rows: threadRows({
      threads: args.threads ?? THREE,
      activeThreadId: args.active ?? 'thread-b',
    }),
  })
