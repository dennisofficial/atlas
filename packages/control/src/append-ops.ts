import {
  acceptAppend,
  blobRefsOf,
  canonicalJson,
  EClaimEnd,
  isMessageInputKind,
  sessionJustFailed,
  stepVisibility,
  type LogHead,
  type PluginViewFold,
  type SessionViewState,
  type RecordEvent,
} from '@dltech/atlas-core'
import { ESessionChangeDomain } from '@dltech/atlas-protocol'
import type { z } from 'zod'

import { runAppendHooks, type AppendHook } from './append-hooks'
import { missingBlobHashes, verifyBlobWrites } from './blob-ops'
import { endBacklogClaimsIn } from './backlog-claim-ops'
import { linkPullRequestOfBranchesIn } from './backlog-pull-request-ops'
import { UnknownThreadError } from './errors'
import { initialLease } from './lease-ops'
import { parseAppendEvents } from './parse-append'
import {
  SeqConflictError,
  type BlobWrite,
  type ControlTx,
  type CommittedSessionView,
  type StoredEvent,
  type ThreadRow,
} from './port'
import type { AppendOutcome, ControlRefusal } from './refusal'
import { settleInputRow } from './settle-input-row'
import { encodeViewState } from './session-view-codec'
import { sessionViewKeyFor } from './session-view-key'
import { appendToViewIn, branchRowsOf, catchUpSessionViewIn, foldEvents } from './session-view-ops'
import { decodeVisibility, toStoredEvent } from './stored-event'
import { runViewHooks, type ViewChangeHook } from './view-hooks'

type ViewSeat =
  | { state: SessionViewState; after: SessionViewState; row: CommittedSessionView }
  | { state: SessionViewState; after: undefined; row: undefined }

const viewSeatOf = (args: {
  state: SessionViewState | undefined
  threadId: string
  sessionId: string
  events: readonly RecordEvent[]
  pluginViews?: readonly PluginViewFold[] | undefined
}): ViewSeat | undefined => {
  if (args.state === undefined) return undefined
  const folded = foldEvents({
    state: args.state,
    events: args.events,
    pluginViews: args.pluginViews,
  })
  if (folded.rebuild) return { state: args.state, after: undefined, row: undefined }
  return {
    state: args.state,
    after: folded.state,
    row: {
      sessionId: args.sessionId,
      threadId: args.threadId,
      atSeq: folded.state.at,
      foldKey: sessionViewKeyFor(args.pluginViews),
      state: encodeViewState(folded.state),
    },
  }
}

const settleViewIn = async (args: {
  tx: ControlTx
  sessionId: string
  row: ThreadRow
  seat: ViewSeat
  head: LogHead
  visibility: string
  events: readonly RecordEvent[]
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<void> => {
  if (args.seat.row !== undefined) {
    const branches = branchRowsOf({ sessionId: args.sessionId, events: args.events })
    if (branches.length > 0) await args.tx.insertSessionBranches(branches)
    return
  }
  await appendToViewIn({
    tx: args.tx,
    sessionId: args.sessionId,
    row: {
      ...args.row,
      headSeq: args.head.seq,
      headHash: args.head.hash,
      visibility: args.visibility,
    },
    state: args.seat.state,
    events: args.events,
    eventSchema: args.eventSchema,
    pluginViews: args.pluginViews,
  })
}

const WAITING_INPUTS_READ = 100

const hasWaitingMessageIn = async (args: {
  tx: ControlTx
  sessionId: string
  after: SessionViewState
}): Promise<boolean> => {
  const waiting = await args.tx.readInboxEntries({
    sessionId: args.sessionId,
    afterId: args.after.failure.failureHead ?? 0,
    limit: WAITING_INPUTS_READ,
    forThread: null,
  })
  return waiting.some((entry) => isMessageInputKind(entry.kind))
}

const endClaimsOfFailureIn = async (args: {
  tx: ControlTx
  sessionId: string
  before: SessionViewState
  after: SessionViewState
  events: readonly RecordEvent[]
  nowIn: () => Promise<string>
}): Promise<void> => {
  const last = args.events.at(-1)
  if (last === undefined) return
  if (!sessionJustFailed({ before: args.before, after: args.after, now: last.at })) return
  if (await hasWaitingMessageIn(args)) return
  await endBacklogClaimsIn({
    tx: args.tx,
    sessionIds: [args.sessionId],
    cause: EClaimEnd.Failed,
    at: await args.nowIn(),
  })
}

export const appendIn = async (params: {
  tx: ControlTx
  threadId: string
  epoch: number
  events: readonly unknown[]
  blobs?: readonly BlobWrite[] | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
  appendHooks?: readonly AppendHook[] | undefined
  viewHooks?: readonly ViewChangeHook[] | undefined
  nowIn?: (() => Promise<string>) | undefined
}): Promise<AppendOutcome> => {
  const { tx } = params
  const opening = await tx.openAppend(params.threadId)
  if (opening === undefined) throw new UnknownThreadError(params.threadId)
  const { row } = opening
  const head: LogHead = { seq: row.headSeq, hash: row.headHash }
  const refuse = (refusal: ControlRefusal): AppendOutcome => ({ ok: false, refusal, head })
  const parsed = parseAppendEvents({
    threadId: params.threadId,
    nextSeq: head.seq + 1,
    raw: params.events,
    eventSchema: params.eventSchema,
  })
  if (!parsed.ok) return refuse(parsed.refusal)
  const accepted = acceptAppend({
    head,
    lease: opening.lease ?? initialLease({ sessionId: row.sessionId }),
    epoch: params.epoch,
    events: parsed.events,
  })
  if (!accepted.ok) return refuse(accepted.refusal)

  const blobs = params.blobs ?? []
  const mismatch = verifyBlobWrites(blobs)
  if (mismatch !== undefined) return refuse(mismatch)
  const missing = await missingBlobHashes({ tx, events: parsed.events, blobs })
  if (missing !== undefined) return refuse(missing)

  let visibility = decodeVisibility(row.visibility)
  const stored: StoredEvent[] = []
  for (const [index, event] of parsed.events.entries()) {
    visibility = stepVisibility(visibility, event)
    await settleInputRow({ tx, sessionId: row.sessionId, event })
    stored.push(toStoredEvent({ event, hash: accepted.hashes[index] as StoredEvent['hash'] }))
  }
  const refHashes = new Set<string>()
  for (const event of parsed.events) {
    for (const ref of blobRefsOf(event)) refHashes.add(ref.hash)
  }
  const state =
    opening.mainThreadId === params.threadId
      ? await catchUpSessionViewIn({
          tx,
          sessionId: row.sessionId,
          row,
          existing: opening.view,
          eventSchema: params.eventSchema,
          pluginViews: params.pluginViews,
        })
      : undefined
  const seat = viewSeatOf({
    state,
    threadId: params.threadId,
    sessionId: row.sessionId,
    events: parsed.events,
    pluginViews: params.pluginViews,
  })
  await tx.insertBlobs(blobs)
  await tx.insertBlobRefs([...refHashes].map((hash) => ({ sessionId: row.sessionId, hash })))
  await runAppendHooks({
    tx,
    sessionId: row.sessionId,
    events: parsed.events,
    hooks: params.appendHooks,
  })
  const swapped = await tx.commitAppend({
    events: stored,
    head: {
      threadId: params.threadId,
      expectedHeadSeq: head.seq,
      headSeq: accepted.head.seq,
      headHash: accepted.head.hash,
      visibility: canonicalJson(visibility),
    },
    ...(seat?.row === undefined ? {} : { view: seat.row }),
    change: {
      sessionId: row.sessionId,
      threadId: params.threadId,
      headSeq: accepted.head.seq,
      domains: [ESessionChangeDomain.Record],
    },
  })
  if (!swapped) throw new SeqConflictError()
  if (seat !== undefined) {
    await settleViewIn({
      tx,
      sessionId: row.sessionId,
      row,
      seat,
      head: accepted.head,
      visibility: canonicalJson(visibility),
      events: parsed.events,
      eventSchema: params.eventSchema,
      pluginViews: params.pluginViews,
    })
  }
  if (seat?.row !== undefined) {
    const moved = {
      tx,
      sessionId: row.sessionId,
      before: seat.state,
      after: seat.after,
      nowIn: params.nowIn ?? (async () => opening.at ?? tx.now()),
    }
    await runViewHooks({ ...moved, hooks: params.viewHooks })
    await endClaimsOfFailureIn({ ...moved, events: parsed.events })
  }
  const observed =
    seat === undefined ? [] : branchRowsOf({ sessionId: row.sessionId, events: parsed.events })
  if (observed.length > 0) {
    await linkPullRequestOfBranchesIn({
      tx,
      sessionId: row.sessionId,
      heads: observed,
      at: params.nowIn ?? (() => tx.now()),
    })
  }
  return { ok: true, head: accepted.head }
}
