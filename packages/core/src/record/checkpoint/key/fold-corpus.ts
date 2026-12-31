import { EInputConsumed, RECORD_ONLY_TYPES, type RecordEventBody } from '../../event'
import { TEAMMATE_RELAY_OWED_KIND, teammateRelayOwedKeyOf } from '../../teammate-relay-debts'
import { TOOL_SEARCH_NAME } from '../../../tools/deferred'
import { CORE_SAMPLES } from './core-samples'
import type { FoldCase } from './fold-case'
import {
  ANSWERED_CALL,
  APPROVAL_ASKED,
  ATTEMPTING,
  CALLED,
  COMMAND_POSTED,
  DISPATCHED,
  OPEN_TURN,
  OPERATOR_ASKED,
  POSTED,
  REWIND_POSTED,
  RESIZING,
  RUN_FAILED,
  SERVICE_OPEN,
  SHELL_OPEN,
  SPAWNED,
  SUBSCRIBED,
  WAITING,
  WAKING,
} from './fold-corpus-prefixes'
import { RECORD_SAMPLES } from './record-samples'

type Bodies = readonly RecordEventBody[]

const SAMPLE_BY_TYPE: Readonly<Record<string, RecordEventBody>> = Object.fromEntries(
  [...Object.values(CORE_SAMPLES), ...Object.values(RECORD_SAMPLES)].flatMap((body) =>
    body.type === 'history-compacted' ? [] : [[body.type, body as RecordEventBody] as const],
  ),
)

const PREFIX_BY_TYPE: Readonly<Record<string, Bodies>> = {
  'input-posted': [],
  'turn-started': [],
  'input-consumed': POSTED,
  'input-withdrawn': POSTED,
  'input-refused': [],
  'command-applied': COMMAND_POSTED,
  'tool-dispatched': CALLED,
  'tool-parked': DISPATCHED,
  'tool-result': DISPATCHED,
  'tool-denied': DISPATCHED,
  'approval-requested': DISPATCHED,
  'approval-answered': APPROVAL_ASKED,
  'classifier-judged': DISPATCHED,
  'permission-granted': DISPATCHED,
  'permission-revoked': [...DISPATCHED, CORE_SAMPLES['permission-granted']],
  'history-rewound': ANSWERED_CALL,
  'history-summarised': ANSWERED_CALL,
  rotated: ANSWERED_CALL,
  'agent-ended': SPAWNED,
  'agent-restarted': SPAWNED,
  'agent-reported': SPAWNED,
  'agent-model-set': SPAWNED,
  'background-shell-ended': SHELL_OPEN,
  'background-shell-awaiting-input': SHELL_OPEN,
  'background-shell-matched': SHELL_OPEN,
  'background-shell-still-running': SHELL_OPEN,
  'service-ended': SERVICE_OPEN,
  'subscription-changed': SUBSCRIBED,
  'subscription-ended': SUBSCRIBED,
  'operator-input-resolved': OPERATOR_ASKED,
  'pod-resized': RESIZING,
  'model-wait-cleared': WAITING,
  'run-failure-dismissed': RUN_FAILED,
  'sandbox-wake-ended': WAKING,
  'workspace-step': ATTEMPTING,
  'workspace-prepared': ATTEMPTING,
  'workspace-prepare-failed': ATTEMPTING,
}

const EVENT_BY_TYPE: Readonly<Record<string, RecordEventBody>> = {
  'run-failure-dismissed': { type: 'run-failure-dismissed', failureSeq: OPEN_TURN.length + 1 },
}

export const CORPUS_TYPES: readonly string[] = [
  ...new Set([
    ...Object.keys(CORE_SAMPLES).filter((type) => type !== 'history-compacted'),
    ...RECORD_ONLY_TYPES,
  ]),
]

const caseOfType = (type: string): FoldCase => {
  const event = EVENT_BY_TYPE[type] ?? SAMPLE_BY_TYPE[type]
  if (event === undefined) throw new Error(`the fold corpus has no sample for ${type}`)
  return { name: type, prefix: PREFIX_BY_TYPE[type] ?? OPEN_TURN, event }
}

const consumedCommand: RecordEventBody = {
  type: 'input-consumed',
  inboxId: 2,
  consumed: EInputConsumed.Command,
  command: { name: 'rewind', argumentText: '', text: '/rewind' },
}

type Scenario = { name: string; events: Bodies }

const PRICED_READING = {
  inputTokens: 1200,
  outputTokens: 300,
  cacheReadTokens: 700,
  cacheWriteTokens: 100,
  contextWindow: 200_000,
  providerId: 'fold-provider',
  modelId: 'fold-model',
  costUsd: 0.25,
  breakdown: [{ label: 'Conversation', tokens: 1500 }],
}

const UNPRICED_READING = {
  inputTokens: 40,
  outputTokens: 10,
  providerId: 'fold-provider',
  modelId: 'fold-model',
}

const ASSISTANT_READ: RecordEventBody = {
  type: 'assistant-said',
  parts: [{ type: 'text', text: 'on it' }],
  usage: PRICED_READING,
}

const TOOL_READ: RecordEventBody = {
  ...CORE_SAMPLES['tool-called'],
  usage: UNPRICED_READING,
}

const DISCOVERY_RESULT: RecordEventBody = {
  ...CORE_SAMPLES['tool-result'],
  name: TOOL_SEARCH_NAME,
  discoveredTools: ['mcp__docs__search', 'mcp__docs__fetch'],
}

const LATER_DISCOVERY_RESULT: RecordEventBody = {
  ...DISCOVERY_RESULT,
  discoveredTools: ['mcp__mail__send'],
}

const lastOf = (events: Bodies): RecordEventBody => {
  const last = events.at(-1)
  if (last === undefined) throw new Error('a fold scenario needs an event')
  return last
}

const caseOfScenario = (scenario: Scenario): FoldCase => ({
  name: scenario.name,
  prefix: scenario.events.slice(0, -1),
  event: lastOf(scenario.events),
})

const SCENARIOS: readonly Scenario[] = [
  {
    name: 'interaction:rewind-then-late-result',
    events: [...DISPATCHED, RECORD_SAMPLES['history-rewound'], CORE_SAMPLES['tool-result']],
  },
  {
    name: 'interaction:rewind-command',
    events: [
      ...REWIND_POSTED,
      consumedCommand,
      { ...RECORD_SAMPLES['history-rewound'], inboxId: 2 },
    ],
  },
  {
    name: 'interaction:summary-then-prompt',
    events: [
      ...ANSWERED_CALL,
      RECORD_SAMPLES['history-summarised'],
      { type: 'user-said', text: 'continue', inboxId: 2 },
    ],
  },
  {
    name: 'interaction:summary-keeps-oom-mark',
    events: [
      ...OPEN_TURN,
      CORE_SAMPLES['pod-ran-out-of-memory'],
      {
        ...RECORD_SAMPLES['history-summarised'],
        fromSeq: 1,
        throughSeq: OPEN_TURN.length + 1,
      },
      { type: 'user-said', text: 'continue', inboxId: 2 },
    ],
  },
  {
    name: 'interaction:rotation-then-turn',
    events: [
      ...ANSWERED_CALL,
      RECORD_SAMPLES['turn-ended'],
      CORE_SAMPLES.rotated,
      { ...RECORD_SAMPLES['turn-started'], turnId: 'turn-2' },
    ],
  },
  {
    name: 'interaction:spawn-then-end',
    events: [...SPAWNED, CORE_SAMPLES['agent-ended'], CORE_SAMPLES['agent-restarted']],
  },
  {
    name: 'interaction:stop-ends-turn',
    events: [
      ...OPEN_TURN,
      { ...RECORD_SAMPLES['input-posted'], inboxId: 2, kind: 'stop', message: undefined },
      { type: 'input-consumed', inboxId: 2, consumed: EInputConsumed.Stop },
      RECORD_SAMPLES['turn-ended'],
    ],
  },
  {
    name: 'interaction:teammate-relay-owed',
    events: [
      ...OPEN_TURN,
      RECORD_SAMPLES['turn-ended'],
      {
        type: 'fact-recorded',
        key: teammateRelayOwedKeyOf('turn-1'),
        kind: TEAMMATE_RELAY_OWED_KIND,
      },
    ],
  },
  {
    name: 'interaction:result-after-turn-end',
    events: [...DISPATCHED, RECORD_SAMPLES['turn-ended'], CORE_SAMPLES['tool-result']],
  },
  {
    name: 'usage:assistant-said',
    events: [...OPEN_TURN, ASSISTANT_READ],
  },
  {
    name: 'usage:tool-called',
    events: [...OPEN_TURN, TOOL_READ],
  },
  {
    name: 'usage:second-reading-on-the-same-model',
    events: [...OPEN_TURN, ASSISTANT_READ, TOOL_READ],
  },
  {
    name: 'usage:summary-after-reading',
    events: [...OPEN_TURN, ASSISTANT_READ, RECORD_SAMPLES['history-summarised']],
  },
  {
    name: 'interaction:command-consumed',
    events: [
      ...COMMAND_POSTED,
      {
        type: 'input-consumed',
        inboxId: 1,
        consumed: EInputConsumed.Command,
        command: { name: 'agent', argumentText: '', text: '/agent' },
      },
    ],
  },
  {
    name: 'discovery:summary-keeps-selection',
    events: [
      ...DISPATCHED,
      DISCOVERY_RESULT,
      RECORD_SAMPLES['history-summarised'],
      { type: 'user-said', text: 'continue', inboxId: 2 },
    ],
  },
  {
    name: 'discovery:rewind-drops-selection',
    events: [...DISPATCHED, DISCOVERY_RESULT, { ...RECORD_SAMPLES['history-rewound'], toSeq: 2 }],
  },
  {
    name: 'discovery:rewind-then-new-search',
    events: [
      ...DISPATCHED,
      DISCOVERY_RESULT,
      { ...RECORD_SAMPLES['history-rewound'], toSeq: 2 },
      LATER_DISCOVERY_RESULT,
    ],
  },
]

export const FOLD_CASES: readonly FoldCase[] = [
  ...CORPUS_TYPES.map(caseOfType),
  ...SCENARIOS.map(caseOfScenario),
]
