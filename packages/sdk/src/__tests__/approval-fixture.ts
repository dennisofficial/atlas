import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ToolDispatcher, type DispatchArgs } from '@dltech/atlas-agent'
import {
  createEventBodySchema,
  toCallId,
  toRunId,
  toThreadId,
  type EventDraft,
} from '@dltech/atlas-core'
import { tool } from 'ai'
import { z } from 'zod'

import { approvalDispatcher, type ToolApproval } from '../approvals'
import { RandomIds } from '../ids'
import { fileStore, type EventStore } from '../store'
import { SdkRecord } from '../store-record'

export const THREAD = toThreadId('main')
export const RUN = toRunId('run-1')
export const CALL = toCallId('call-1')
export const ids = new RandomIds()
export const storeDirectory = (): Promise<string> => mkdtemp(join(tmpdir(), 'sdk-approvals-'))
export const recordOver = (store: EventStore): SdkRecord =>
  new SdkRecord({ ids, store, bodySchema: createEventBodySchema({}) })
export const freshRecord = async (): Promise<SdkRecord> =>
  recordOver(fileStore(await storeDirectory()))

export const callOf = (args: { callId?: string; input?: unknown } = {}) => ({
  callId: toCallId(args.callId ?? CALL),
  name: 'write',
  input: args.input ?? { path: 'a.txt' },
  runId: RUN,
  threadId: THREAD,
})

export const requestedDrafts = (callId = CALL): readonly EventDraft[] => [
  { type: 'approval-requested', callId, reason: 'ask' },
]

class RecordingDispatcher extends ToolDispatcher {
  readonly calls: string[] = []

  override async dispatch(args: DispatchArgs): Promise<readonly EventDraft[]> {
    this.calls.push(args.call.callId)
    return [
      { type: 'tool-result', callId: args.call.callId, name: args.call.name, modelText: 'ran' },
    ]
  }
}

export const rigOf = async (args?: {
  needsApproval?: boolean | ((input: unknown) => boolean) | undefined
  toolApproval?: ToolApproval
  record?: SdkRecord
}) => {
  const inner = new RecordingDispatcher()
  const needsApproval = args !== undefined && 'needsApproval' in args ? args.needsApproval : true
  const write = tool({
    description: 'write a file',
    inputSchema: z.object({ path: z.string() }),
    execute: async ({ path }) => `wrote ${path}`,
    ...(needsApproval !== undefined && { needsApproval }),
  })
  const dispatcher = approvalDispatcher({
    dispatcher: inner,
    tools: { write },
    toolApproval: args?.toolApproval,
  })
  const record = args?.record ?? (await freshRecord())
  const run = async (call = callOf()) =>
    dispatcher.dispatch({
      call,
      signal: new AbortController().signal,
      projectDirectory: '/tmp/project',
      events: await record.composedEvents({ threadId: THREAD }),
    })
  return { inner, record, run }
}

export const kindsOf = (drafts: readonly EventDraft[]): readonly string[] =>
  drafts.map((d) => d.type)
