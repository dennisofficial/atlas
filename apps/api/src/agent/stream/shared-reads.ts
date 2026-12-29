import { clientEventOf } from './client-event'
import type { FollowPlane } from './follow-types'

type ReadEventsParams = Parameters<FollowPlane['readEvents']>[0]
type ReadEventsPage = Awaited<ReturnType<FollowPlane['readEvents']>>

const shareInFlight = <P, R>(args: {
  call: (params: P) => Promise<R>
  keyOf: (params: P) => string
}): ((params: P) => Promise<R>) => {
  const pending = new Map<string, Promise<R>>()
  return (params) => {
    const key = args.keyOf(params)
    const existing = pending.get(key)
    if (existing !== undefined) return existing
    const started = args.call(params)
    pending.set(key, started)
    const forget = (): void => {
      pending.delete(key)
    }
    started.then(forget, forget)
    return started
  }
}

const readKey = (params: ReadEventsParams): string =>
  JSON.stringify([
    params.threadId,
    params.afterSeq,
    params.limit,
    params.visible,
    params.maxBytes,
    params.hiddenTypes,
  ])

const clientPageOf = (page: ReadEventsPage): ReadEventsPage => ({
  ...page,
  events: page.events.map(clientEventOf),
})

export const sharedReads = (plane: FollowPlane): FollowPlane => ({
  readSession: (params) => plane.readSession(params),
  readThread: (params) => plane.readThread(params),
  readSessionView: (params) => plane.readSessionView(params),
  readPrompts: (params) => plane.readPrompts(params),
  listSessionDigests: (params) => plane.listSessionDigests(params),
  readDigestPullRequest: (params) => plane.readDigestPullRequest(params),
  head: shareInFlight({ call: (params) => plane.head(params), keyOf: (params) => params.threadId }),
  readEvents: shareInFlight({
    call: async (params) => clientPageOf(await plane.readEvents(params)),
    keyOf: readKey,
  }),
  readEventCursor: (params) => plane.readEventCursor(params),
  readTailBase: (params) => plane.readTailBase(params),
  sessionViewKey: () => plane.sessionViewKey(),
})
