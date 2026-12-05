import { createHash } from 'node:crypto'
import { join } from 'node:path'

import { ECallFailure, ECallStatus, type CallOp, type CallResult } from '@dltech/atlas-protocol'
import {
  EOperatorRequestKind,
  EOperatorRequestOutcome,
  INBOX_KIND_OPERATOR_ANSWER,
  OPERATOR_TOOL_NAMES,
  deliveredTextOf,
  operatorAnswerPayloadSchema,
  operatorRequestSchema,
  refusalTextOf,
  type OperatorAnswerPayload,
  type OperatorRequest,
} from '@dltech/atlas-plugin-operator/core'
import {
  openParkedCallsOf,
  parkedResultDraft,
  type CallId,
  type EventDraft,
  type InboxEntry,
  type JsonValue,
  type RunId,
  type ThreadId,
} from '@dltech/atlas-core'

import type { RemoteCalls } from '../calls/remote-calls'
import type { AppendBody, SessionRecord } from './record/record-adapter'

const REQUESTS_DIRECTORY = 'requests'
const REQUESTS_FILE_MODE = 0o600
const CALL_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
const CANCELLED_REASON = 'the operator cancelled the request'
const UNDECRYPTABLE_REASON = 'the stored answer could not be decrypted'

export const OPERATOR_ANSWER_KIND = INBOX_KIND_OPERATOR_ANSWER

export type OperatorAnswerOutcome = { wakesTurn: boolean; pending?: boolean }

export type OperatorAnswerHandling = { podless?: boolean | undefined }

export type OperatorAnswerIntake = {
  handle(entry: InboxEntry, handling?: OperatorAnswerHandling): Promise<OperatorAnswerOutcome>
  cancelOpen(args: { reason: string }): Promise<void>
  podReady(signal: AbortSignal): Promise<boolean>
}

export type OperatorAnswersArgs = {
  calls: RemoteCalls
  sessionId: string
  threadId: ThreadId
  sessionDir: string
  openValue: (sealed: string) => string
  record: SessionRecord
  newRunId: () => RunId
  podReady?: ((signal: AbortSignal) => Promise<boolean>) | undefined
}

const PENDING: OperatorAnswerOutcome = { wakesTurn: false, pending: true }

const typedLineOf = (value: string): string => (value.endsWith('\n') ? value : `${value}\n`)

type OpenCall = { callId: CallId; name: string; request: OperatorRequest }

type Delivery =
  | { ok: true; path?: string | undefined; shellId?: string | undefined; bytes: number }
  | { ok: false; reason: string }

type Opened = { ok: true; value: string } | { ok: false; reason: string }

const payloadOf = (payload: string): OperatorAnswerPayload | undefined => {
  let parsed: unknown
  try {
    parsed = JSON.parse(payload)
  } catch {
    return undefined
  }
  const answer = operatorAnswerPayloadSchema.safeParse(parsed)
  return answer.success ? answer.data : undefined
}

export const isCancelAnswer = (entry: InboxEntry): boolean => {
  if (entry.kind !== OPERATOR_ANSWER_KIND) return false
  const payload = payloadOf(entry.payload)
  return payload !== undefined && 'cancel' in payload
}

const fileNameOf = (callId: string): string =>
  CALL_ID_PATTERN.test(callId) ? callId : createHash('sha256').update(callId).digest('hex')

export const operatorAnswersOf = (args: OperatorAnswersArgs): OperatorAnswerIntake => {
  const invoke = async (params: {
    call: OpenCall
    op: CallOp
    keys: string[]
  }): Promise<CallResult> => {
    const key = `operator:${args.sessionId}:${fileNameOf(params.call.callId)}:${params.op.op}`
    params.keys.push(key)
    return args.calls.invoke({ key, op: params.op })
  }

  const ackAll = async (keys: readonly string[]): Promise<void> => {
    await Promise.all(keys.map((key) => args.calls.ack({ key }).catch(() => undefined)))
  }

  const operatorCalls = async () => {
    const cache = args.record.eventCache()
    if (cache.loopState().parked.size === 0) return []
    await cache.loopsReady()
    return openParkedCallsOf(cache.visibleLoopEvents()).filter((open) =>
      OPERATOR_TOOL_NAMES.includes(open.name),
    )
  }

  const openCallOf = async (callId: string): Promise<OpenCall | undefined> => {
    const open = (await operatorCalls()).find((candidate) => candidate.callId === callId)
    if (open === undefined) return undefined
    const parsed = operatorRequestSchema.safeParse(open.request)
    if (!parsed.success) return undefined
    return { callId: open.callId, name: open.name, request: parsed.data }
  }

  const append = async (drafts: readonly AppendBody[]): Promise<void> => {
    if (drafts.length === 0) return
    await args.record.append({ threadId: args.threadId, runId: args.newRunId(), drafts })
  }

  const closingDraft = (
    params: { call: { callId: CallId; name: string }; output: JsonValue } & (
      | { modelText: string }
      | { refusal: string }
    ),
  ): EventDraft =>
    parkedResultDraft({
      callId: params.call.callId,
      name: params.call.name,
      output: params.output,
      ...('modelText' in params
        ? { modelText: params.modelText }
        : { error: { message: refusalTextOf(params.refusal) } }),
    })

  const deliver = async (params: {
    call: OpenCall
    value: string
    keys: string[]
  }): Promise<Delivery> => {
    const { call, keys } = params
    if (call.request.kind === EOperatorRequestKind.Shell) {
      const shellId = call.request.shellId
      const data = typedLineOf(params.value)
      const written = await invoke({
        call,
        keys,
        op: { op: 'shells.write', shellId, data, end: false },
      })
      if (written.status === ECallStatus.Failed)
        return {
          ok: false,
          reason: `the value could not be typed into shell ${shellId}: ${written.error.message}`,
        }
      return { ok: true, shellId, bytes: Buffer.byteLength(data, 'utf8') }
    }
    const bytes = Buffer.byteLength(params.value, 'utf8')
    const directory = join(args.sessionDir, REQUESTS_DIRECTORY)
    const path = join(directory, fileNameOf(params.call.callId))
    const made = await invoke({ call, keys, op: { op: 'mkdir', path: directory } })
    if (made.status === ECallStatus.Failed && made.error.code !== ECallFailure.AlreadyExists)
      return {
        ok: false,
        reason: `the requests directory could not be created: ${made.error.message}`,
      }
    const written = await invoke({
      call,
      keys,
      op: { op: 'writeFile', path, content: params.value, mode: REQUESTS_FILE_MODE },
    })
    if (written.status === ECallStatus.Failed)
      return { ok: false, reason: `the value could not be written: ${written.error.message}` }
    return { ok: true, path, bytes }
  }

  const openOf = (sealed: string): Opened => {
    try {
      return { ok: true, value: args.openValue(sealed) }
    } catch (error) {
      return {
        ok: false,
        reason: `${UNDECRYPTABLE_REASON}: ${error instanceof Error ? error.message : String(error)}`,
      }
    }
  }

  const podReady = async (signal: AbortSignal): Promise<boolean> =>
    args.podReady === undefined ? true : await args.podReady(signal)

  const handle = async (
    entry: InboxEntry,
    handling?: OperatorAnswerHandling,
  ): Promise<OperatorAnswerOutcome> => {
    const payload = payloadOf(entry.payload)
    if (payload === undefined) return { wakesTurn: false }
    const call = await openCallOf(payload.callId)
    if (call === undefined) return { wakesTurn: false }

    if ('cancel' in payload) {
      await append([
        closingDraft({
          call,
          output: { outcome: EOperatorRequestOutcome.Cancelled, reason: CANCELLED_REASON },
          refusal: CANCELLED_REASON,
        }),
      ])
      return { wakesTurn: true }
    }

    const opened = openOf(payload.sealedValue)
    if (opened.ok && handling?.podless === true) return PENDING
    const keys: string[] = []
    const delivery: Delivery = opened.ok
      ? await deliver({ call, value: opened.value, keys })
      : opened
    const output: JsonValue = delivery.ok
      ? {
          outcome: EOperatorRequestOutcome.Delivered,
          ...(delivery.path === undefined ? {} : { path: delivery.path }),
          bytes: delivery.bytes,
        }
      : { outcome: EOperatorRequestOutcome.Failed, reason: delivery.reason }
    const closing = delivery.ok
      ? closingDraft({
          call,
          output,
          modelText: deliveredTextOf({
            kind: call.request.kind,
            path: delivery.path,
            shellId: delivery.shellId,
            bytes: delivery.bytes,
          }),
        })
      : closingDraft({ call, output, refusal: delivery.reason })
    await append([closing])
    await ackAll(keys)
    return { wakesTurn: true }
  }

  const cancelOpen = async (params: { reason: string }): Promise<void> => {
    const open = await operatorCalls()
    if (open.length === 0) return
    await append(
      open.map((call) =>
        closingDraft({
          call,
          output: { outcome: EOperatorRequestOutcome.Cancelled, reason: params.reason },
          refusal: params.reason,
        }),
      ),
    )
  }

  return { handle, cancelOpen, podReady }
}
