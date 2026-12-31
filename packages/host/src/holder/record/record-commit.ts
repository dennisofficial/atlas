import type { Event, LogHead, RecordEvent, RecordEventType } from '@dltech/atlas-core'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import { markDispatched, scopeKeyOf } from '../../calls/call-scope'
import type { RemoteCalls } from '../../calls/remote-calls'
import { abortErrorOf, RecordCorruptionError, type AppendBody } from './append-drafts'
import type { RecordCache } from './record-cache'

export const ackDaemonScope = async (args: {
  callId: string
  name: string
  runId: string
  daemonTools: ReadonlySet<string>
  remoteCalls: RemoteCalls
  log?: LogPort | undefined
}): Promise<void> => {
  if (!args.daemonTools.has(args.name)) return
  try {
    await args.remoteCalls.ackScope({
      scopeKey: scopeKeyOf({ runId: args.runId, callId: args.callId }),
    })
  } catch (error) {
    args.log?.error({
      source: 'holder.record',
      message: `acking the daemon scope of ${args.name} failed; the daemon prunes it at boot`,
      data: { tool: args.name },
      ...logFieldsOf({ error }),
    })
  }
}

export const ackRecordedDaemonResults = async (args: {
  cache: RecordCache
  daemonTools: ReadonlySet<string>
  remoteCalls: RemoteCalls
  log?: LogPort | undefined
}): Promise<void> => {
  try {
    await args.cache.whenLoaded()
  } catch (error) {
    args.log?.error({
      source: 'holder.record',
      message:
        'the record never loaded, so its daemon scopes stay unacked; the daemon prunes them at boot',
      ...logFieldsOf({ error }),
    })
    return
  }
  const events = args.cache.tail(args.cache.bookkeeping().lastUserSaidSeq())
  const dispatched = new Map<string, { runId: string; name: string }>()
  for (const event of events) {
    if (event.type === 'tool-dispatched') {
      dispatched.set(event.callId, { runId: event.runId, name: event.name })
      continue
    }
    if (event.type !== 'tool-result') continue
    const call = dispatched.get(event.callId)
    if (call === undefined) continue
    dispatched.delete(event.callId)
    await ackDaemonScope({
      callId: event.callId,
      name: event.name,
      runId: call.runId,
      daemonTools: args.daemonTools,
      remoteCalls: args.remoteCalls,
      ...(args.log === undefined ? {} : { log: args.log }),
    })
  }
}

export const prepareDraft = async (
  args: { cache: RecordCache; daemonTools: ReadonlySet<string>; remoteCalls: RemoteCalls },
  draft: AppendBody,
): Promise<AppendBody | undefined> => {
  if (draft.type !== 'tool-dispatched') return draft
  if (draft.detached === true) return draft
  if (args.cache.bookkeeping().findDispatched(draft.callId) !== undefined) return undefined
  const bootId = await dispatchBootOf({
    draft,
    daemonTools: args.daemonTools,
    link: args.remoteCalls,
  })
  if (bootId === undefined) return draft
  return { ...draft, bootId: draft.bootId ?? bootId }
}

export const markRecordedDispatches = (args: {
  drafts: readonly AppendBody[]
  committed: readonly Event[]
  cache: RecordCache
  daemonTools: ReadonlySet<string>
}): void => {
  for (const draft of args.drafts) {
    if (draft.type !== 'tool-dispatched' || draft.detached === true) continue
    const recordedNow = args.committed.some(
      (event) => event.type === 'tool-dispatched' && event.callId === draft.callId,
    )
    if (recordedNow && !args.daemonTools.has(draft.name)) continue
    const bootId = args.cache.bookkeeping().findDispatched(draft.callId)?.bootId
    if (bootId !== undefined && bootId !== null) markDispatched({ bootId })
  }
}

export type DispatchBootLink = {
  linked(): boolean
  bootId(): string | undefined
  ready(): Promise<unknown>
}

export const hasDaemonDispatchOf = (args: {
  drafts: readonly AppendBody[]
  daemonTools: ReadonlySet<string>
}): boolean =>
  args.drafts.some(
    (draft) =>
      draft.type === 'tool-dispatched' &&
      draft.detached !== true &&
      args.daemonTools.has(draft.name),
  )

const readyOrAbort = async (args: {
  link: DispatchBootLink
  signal?: AbortSignal | undefined
}): Promise<void> => {
  const { signal } = args
  if (signal === undefined) {
    await args.link.ready()
    return
  }
  if (signal.aborted) throw abortErrorOf(signal)
  await new Promise<void>((resolve, reject) => {
    const handleAbort = (): void => reject(abortErrorOf(signal))
    signal.addEventListener('abort', handleAbort, { once: true })
    void args.link.ready().then(
      () => {
        signal.removeEventListener('abort', handleAbort)
        resolve()
      },
      (error: unknown) => {
        signal.removeEventListener('abort', handleAbort)
        reject(error)
      },
    )
  })
}

const boundBootOf = async (args: {
  link: DispatchBootLink
  signal?: AbortSignal | undefined
}): Promise<string> => {
  await readyOrAbort(args)
  const bootId = args.link.bootId()
  if (bootId === undefined) {
    throw new RecordCorruptionError('the daemon link had no bootId after ready() resolved')
  }
  return bootId
}

export const boundDaemonDraftsOf = async (args: {
  drafts: readonly AppendBody[]
  daemonTools: ReadonlySet<string>
  link: DispatchBootLink
  signal?: AbortSignal | undefined
}): Promise<readonly AppendBody[]> => {
  const bound: AppendBody[] = []
  for (const draft of args.drafts) {
    if (draft.type !== 'tool-dispatched' || draft.detached === true) {
      bound.push(draft)
      continue
    }
    if (!args.daemonTools.has(draft.name) || draft.bootId !== undefined) {
      bound.push(draft)
      continue
    }
    const bootId = await boundBootOf({ link: args.link, signal: args.signal })
    bound.push({ ...draft, bootId })
  }
  return bound
}

export const dispatchBootOf = async (args: {
  draft: Extract<AppendBody, { type: 'tool-dispatched' }>
  daemonTools: ReadonlySet<string>
  link: DispatchBootLink
}): Promise<string | undefined> => {
  if (args.draft.bootId !== undefined) return args.draft.bootId
  if (!args.daemonTools.has(args.draft.name)) {
    return args.link.linked() ? args.link.bootId() : undefined
  }
  return await boundBootOf({ link: args.link })
}

export const resyncHead = async (
  args: {
    plane: {
      head(params: { threadId: string }): Promise<LogHead>
      readEvents(params: {
        threadId: string
        afterSeq: number
        limit: number
        visible: boolean
        hiddenTypes?: readonly RecordEventType[] | undefined
      }): Promise<{ events: RecordEvent[]; next?: number | undefined }>
    }
    threadId: string
  },
  cache: RecordCache,
): Promise<void> => {
  let lastSeq = cache.currentHead().seq
  for (;;) {
    const head = await args.plane.head({ threadId: args.threadId })
    const target: LogHead =
      head.seq > lastSeq ? head : { seq: lastSeq, hash: cache.currentHead().hash }
    for (;;) {
      const page = await args.plane.readEvents({
        threadId: args.threadId,
        afterSeq: lastSeq,
        limit: 1000,
        visible: false,
      })
      if (page.events.length > 0) {
        const last = page.events[page.events.length - 1]
        if (last !== undefined) lastSeq = last.seq
        await cache.resolveBlobsOf(page.events)
        cache.extend({ events: page.events, head: { seq: lastSeq, hash: target.hash } })
      }
      if (page.next === undefined) break
    }
    if (target.seq <= lastSeq) {
      cache.replaceHead(target)
      await cache.reloadAfterEdit()
      return
    }
  }
}
