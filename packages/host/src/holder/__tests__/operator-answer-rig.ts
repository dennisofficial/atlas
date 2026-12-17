import { join } from 'node:path'

import {
  loopStateOf,
  stampDrafts,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  type Event,
  type EventDraft,
  type EventEnvelope,
  type InboxEntry,
  type JsonValue,
} from '@dltech/atlas-core'
import { EOperatorRequestKind } from '@dltech/atlas-plugin-operator/core'
import { ECallFailure, ECallStatus, type CallOp, type CallResult } from '@dltech/atlas-protocol'

import type { RemoteCalls } from '../../calls/remote-calls'
import { operatorAnswersOf } from '../operator-answer'
import type { SessionRecord } from '../record/record-adapter'

export const SESSION = 'ses_1'
export const THREAD = toThreadId('thr_1')
export const SESSION_DIR = '/atlas/home/sessions/ses_1'
export const CALL = toCallId('call_1')
export const OTHER = toCallId('call_2')
export const VALUE = 'marked-value-6f2a'
export const PATH = join(SESSION_DIR, 'requests', 'call_1')

const SEAL_MARK = 'sealed.'

export const sealedOf = (value: string): string =>
  `${SEAL_MARK}${Buffer.from(value, 'utf8').toString('base64')}`

export const openValue = (sealed: string): string => {
  if (!sealed.startsWith(SEAL_MARK)) throw new Error('malformed sealed value')
  return Buffer.from(sealed.slice(SEAL_MARK.length), 'base64').toString('utf8')
}

const envelopeAt = (index: number): EventEnvelope => ({
  id: toEventId(`evt_${index + 1}`),
  seq: index + 1,
  threadId: THREAD,
  runId: toRunId('run_1'),
  depth: 0,
  at: '2026-11-12T03:00:00.000Z',
})

export const eventsOf = (drafts: readonly EventDraft[]): Event[] =>
  stampDrafts({ drafts, envelopes: drafts.map((_draft, index) => envelopeAt(index)) })

export const inputRequest = {
  kind: EOperatorRequestKind.Input,
  prompt: 'the login code',
} as const satisfies JsonValue

export const shellRequest = {
  kind: EOperatorRequestKind.Shell,
  prompt: 'the login code',
  shellId: 'shl_1',
} as const satisfies JsonValue

export const parkDrafts = (args: {
  callId: typeof CALL | typeof OTHER
  name?: string
  request?: JsonValue | undefined
}): EventDraft[] => {
  const name = args.name ?? 'operator_input'
  return [
    { type: 'tool-called', callId: args.callId, name, input: {}, ordinal: 0 },
    { type: 'tool-dispatched', callId: args.callId, name },
    {
      type: 'tool-parked',
      callId: args.callId,
      name,
      ...(args.request === undefined ? {} : { request: args.request }),
    },
  ]
}

const answerEntryOf = (payload: JsonValue): InboxEntry => ({
  inboxId: 7,
  sessionId: SESSION,
  kind: 'operator-answer',
  payload: JSON.stringify(payload),
  postedAt: '2026-11-12T03:00:00.000Z',
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

export const entryOf = (args?: {
  callId?: string | undefined
  value?: string | undefined
}): InboxEntry =>
  answerEntryOf({ callId: args?.callId ?? CALL, sealedValue: sealedOf(args?.value ?? VALUE) })

export const cancelEntryOf = (callId: string = CALL): InboxEntry =>
  answerEntryOf({ callId, cancel: true })

export type AnswerRigOptions = {
  kind?: 'input' | 'shell' | undefined
  drafts?: readonly EventDraft[] | undefined
  failure?: { code: ECallFailure; op: string } | undefined
  loadLoops?: (() => Promise<void>) | undefined
  podReady?: ((signal: AbortSignal) => Promise<boolean>) | undefined
  openValue?: ((sealed: string) => string) | undefined
}

export const answerRigOf = (options?: AnswerRigOptions) => {
  const request = options?.kind === 'shell' ? shellRequest : inputRequest
  const drafts: EventDraft[] = [...(options?.drafts ?? parkDrafts({ callId: CALL, request }))]
  const appended: EventDraft[] = []
  const calls: CallOp[] = []
  const unacked = new Map<string, CallResult>()
  const acked: string[] = []
  const resultOf = (op: CallOp): CallResult => {
    if (options?.failure?.op === op.op)
      return {
        status: ECallStatus.Failed,
        op: op.op,
        error: { code: options.failure.code, message: `${op.op} refused` },
      }
    return { status: ECallStatus.Ok, op: op.op, value: null } as unknown as CallResult
  }
  const callsPort = {
    invoke: async ({ key, op }: { key: string; op: CallOp }): Promise<CallResult> => {
      const replayed = unacked.get(key)
      if (replayed !== undefined) return replayed
      calls.push(op)
      const result = resultOf(op)
      unacked.set(key, result)
      return result
    },
    ack: async ({ key }: { key: string }): Promise<void> => {
      unacked.delete(key)
      acked.push(key)
    },
  } as unknown as RemoteCalls
  let loopsLoaded = options?.loadLoops === undefined
  const record = {
    append: async ({ drafts: added }: { drafts: readonly EventDraft[] }): Promise<never[]> => {
      appended.push(...added)
      drafts.push(...added)
      return []
    },
    eventCache: () => ({
      loopState: () => loopStateOf({ events: eventsOf(drafts) }),
      loopsReady: async () => {
        await options?.loadLoops?.()
        loopsLoaded = true
      },
      visibleLoopEvents: () => {
        if (!loopsLoaded)
          throw new Error('the record window below the claimed head is still loading')
        return eventsOf(drafts)
      },
    }),
  } as unknown as SessionRecord

  return {
    intake: operatorAnswersOf({
      calls: callsPort,
      sessionId: SESSION,
      threadId: THREAD,
      sessionDir: SESSION_DIR,
      openValue: options?.openValue ?? openValue,
      record,
      newRunId: () => toRunId('run_2'),
      ...(options?.podReady === undefined ? {} : { podReady: options.podReady }),
    }),
    appended,
    draftLog: drafts,
    calls,
    unacked: () => [...unacked.keys()],
    acked,
    events: () => eventsOf(drafts),
    park: async (callId: typeof CALL | typeof OTHER, parkedRequest: JsonValue | undefined) => {
      drafts.push(...parkDrafts({ callId, request: parkedRequest }))
    },
  }
}
