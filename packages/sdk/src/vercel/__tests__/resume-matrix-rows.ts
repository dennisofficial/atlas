import type { RemoteStoredEvent } from '../../remote/types'
import type { StreamedUserMessage, UserMessagePart } from '../user-messages'
import type { UiStreamOptions } from '../ui-chunks'
import { assistant, call, chunk, result, storedRow, turnEnd, user } from './resume-fixture'

export const matrixRows: RemoteStoredEvent[] = [
  assistant(1, 'first'),
  call(2),
  user(3, 'steer now'),
  result(4),
  assistant(5, 'after steer'),
  turnEnd(6),
  call(7, 'write', 'c2', 'r2'),
  storedRow(8, { type: 'approval-requested', callId: 'c2', reason: 'approve?' }, 'r2'),
  turnEnd(9, 'paused', 'r2'),
  storedRow(10, { type: 'approval-answered', callId: 'c2', approved: true }, 'r2'),
  result(11, 'write', 'c2', 'r2'),
  assistant(12, 'after approval', 'r2'),
  turnEnd(13, 'completed', 'r2'),
  call(14, 'bash', 'c3', 'r3'),
  storedRow(15, { type: 'approval-requested', callId: 'c3', reason: 'approve?' }, 'r3'),
  turnEnd(16, 'paused', 'r3'),
  storedRow(17, { type: 'turn-started', turnId: 'turn3', cause: 'input' }),
  user(18, 'keep'),
  user(19, 'withhold'),
  assistant(20, 'next', 'r4'),
  turnEnd(21, 'completed', 'r4'),
  storedRow(
    22,
    {
      type: 'assistant-said',
      parts: [
        { type: 'reasoning', text: 'thinking' },
        { type: 'text', text: 'reasoned' },
      ],
    },
    'r5',
  ),
  call(23, 'bash', 'c5', 'r5'),
  storedRow(
    24,
    {
      type: 'tool-result',
      name: 'bash',
      callId: 'c5',
      output: 'hidden',
      policy: { result: 'withheld' },
    },
    'r5',
  ),
  turnEnd(25, 'completed', 'r5'),
  assistant(26, 'partial', 'r6'),
  storedRow(
    27,
    { type: 'run-failed', failure: { kind: 'provider', message: 'provider failed' } },
    'r6',
  ),
  turnEnd(28, 'failed', 'r6'),
  storedRow(
    29,
    { type: 'run-failed', failure: { kind: 'provider', message: 'provider failed' } },
    'r7',
  ),
  turnEnd(30, 'failed', 'r7'),
  call(31, 'final_answer', 'f1', 'r8'),
  storedRow(
    32,
    { type: 'tool-result', name: 'final_answer', callId: 'f1', output: { ok: true } },
    'r8',
  ),
  turnEnd(33, 'completed', 'r8'),
  chunk(34, { type: 'text-start', id: 't1' }, 'r9'),
  chunk(35, { type: 'text-delta', id: 't1', text: 'held ' }, 'r9'),
  chunk(36, { type: 'text-delta', id: 't1', text: 'trailing' }, 'r9'),
  chunk(37, { type: 'text-end', id: 't1' }, 'r9'),
  assistant(38, 'held trailing', 'r9'),
  turnEnd(39, 'completed', 'r9'),
  assistant(40, 'unfinished', 'r10'),
]

const markOf = (message: StreamedUserMessage): UserMessagePart | undefined =>
  message.text === 'withhold'
    ? undefined
    : { type: 'data-user-message', data: message, id: message.id }

export const matrixOptions: UiStreamOptions = {
  includeReasoning: true,
  includeToolInputs: true,
  includeToolResults: true,
  includeUserMessages: markOf,
  redact: (value) => value,
}

export const redactingOptions: UiStreamOptions = {
  ...matrixOptions,
  redact: (value) => String(value).replaceAll('trailing', '[secret]'),
}
