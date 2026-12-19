import { ETurnStatus } from '@dltech/atlas-agent'
import {
  EFinishReason,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  type Event,
} from '@dltech/atlas-core'

import { TurnControls, type ControlOptions, type ControlResult } from '../controls'
import type { AgentEvent } from '../index'

const threadId = toThreadId('thd_test')
const at = '2026-01-01T00:00:00.000Z'

export const envelope = (seq: number, runId: string) => ({
  id: toEventId(`evt_${seq}`),
  seq,
  threadId,
  runId: toRunId(runId),
  depth: 0,
  at,
})

const usage = (costUsd?: number) => ({
  inputTokens: 10,
  outputTokens: 5,
  ...(costUsd === undefined ? {} : { costUsd }),
})

export const said = (args: {
  seq: number
  runId: string
  text?: string
  finish?: EFinishReason
  costUsd?: number
  priced?: boolean
}): Event => ({
  ...envelope(args.seq, args.runId),
  type: 'assistant-said',
  parts: args.text === undefined ? [] : [{ type: 'text', text: args.text }],
  ...(args.finish === undefined ? {} : { finish: args.finish }),
  ...(args.priced === true ? {} : { usage: usage(args.costUsd) }),
})

export const toolSaid = (args: { seq: number; runId: string; costUsd?: number }): Event =>
  said({ ...args, finish: EFinishReason.ToolCalls })

export const called = (
  seq: number,
  runId: string,
  callId: string,
  args: { ordinal?: number; costUsd?: number } = {},
): Event => ({
  ...envelope(seq, runId),
  type: 'tool-called',
  callId: toCallId(callId),
  name: 'echo',
  input: {},
  ordinal: args.ordinal ?? 0,
  ...(args.costUsd === undefined ? {} : { usage: usage(args.costUsd) }),
})

export const userSaid = (seq: number, runId: string, text = 'go'): Event => ({
  ...envelope(seq, runId),
  type: 'user-said',
  text,
})

export const settled = (seq: number, runId: string, callId: string): Event => ({
  ...envelope(seq, runId),
  type: 'tool-result',
  callId: toCallId(callId),
  name: 'echo',
  output: 'ok',
})

export const wrapped = (event: Event): AgentEvent => ({ type: 'event', event })

export const completed = (text?: string): ControlResult => ({
  status: ETurnStatus.Completed,
  runId: toRunId('run_1'),
  text,
})

export const interrupted = (runId: string): ControlResult => ({
  status: ETurnStatus.Interrupted,
  runId: toRunId(runId),
  committed: true,
  text: undefined,
})

export const control = (options: ControlOptions) => {
  const turn = new TurnControls(options)
  const controller = new AbortController()
  return { turn, controller }
}

export const start = (turn: TurnControls, controller: AbortController) => {
  turn.begin({ controller, events: [], resume: false })
}

export const resume = (
  turn: TurnControls,
  controller: AbortController,
  events: readonly Event[],
) => {
  turn.begin({ controller, events, resume: true })
}
