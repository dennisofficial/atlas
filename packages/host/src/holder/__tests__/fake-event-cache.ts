import {
  foldHostState,
  foldKeyOf,
  initialHostState,
  queuedSinceOf,
  toThreadId,
  visibleLoopEvents,
  type LogHead,
  type RecordEvent,
  type ThreadId,
} from '@dltech/atlas-core'

const NO_HASH = '' as LogHead['hash']

let keyWithoutViews: string | undefined

export const fakeEventCache = (args: {
  events: () => readonly RecordEvent[]
  threadId?: ThreadId | undefined
}) => {
  const state = () =>
    foldHostState({
      state: { ...initialHostState, threadId: args.threadId },
      events: args.events(),
    })
  return {
    threadId: () => args.threadId ?? args.events()[0]?.threadId ?? toThreadId('thread-1'),
    ready: async () => undefined,
    windowEvents: () => args.events(),
    loadedEvents: () => args.events(),
    tail: (seq: number) => args.events().filter((event) => event.seq > seq),
    hostState: state,
    loopState: () => state().loop.state,
    visibleLoopEvents: () => visibleLoopEvents(args.events()),
    loopEventsAfter: (seq: number) =>
      visibleLoopEvents(args.events()).filter((event) => event.seq > seq),
    foldVersion: () => {
      keyWithoutViews ??= foldKeyOf({ views: [] })
      return keyWithoutViews
    },
    currentHead: () => ({ seq: args.events().at(-1)?.seq ?? 0, hash: NO_HASH }),
    queuedSince: () => queuedSinceOf(state().pending),
  }
}
