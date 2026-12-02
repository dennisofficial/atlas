import { ETurnEndedBy, ETurnOutcome, type RecordEvent } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import { callIdOf, isDoneResult } from './fault-support'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import type { HostKnobs, HostProcess, ReadEvent } from '../../testing/fault-rig'

const BASH_CALL = 'goal-bash'
const COMPLETE_CALL = 'goal-complete'
const GOAL_TEXT = 'ship the goal'
const PROMPT = `/goal ${GOAL_TEXT}`
const TURN_ONE_TEXT = 'goal turn one finished'
const TURN_TWO_TEXT = 'the goal is met'

const KNOBS: HostKnobs = { plugins: true }

const SHOWN = [
  'goal-set',
  'goal-completed',
  'nudge',
  'turn-started',
  'turn-ended',
  'tool-dispatched',
  'tool-result',
  'assistant-said',
] as const

const labelOf = (row: ReadEvent): string | undefined => (row.event as { label?: string }).label

const turnIdOf = (row: ReadEvent): string | undefined => (row.event as { turnId?: string }).turnId

const recordOf = (ctx: HandoffContext): Promise<ReadEvent[]> => ctx.record()

const rowsOf = (record: readonly ReadEvent[], type: string): ReadEvent[] =>
  record.filter((row) => row.type === type)

const nudgesLabelled = (record: readonly ReadEvent[], label: string): ReadEvent[] =>
  rowsOf(record, 'nudge').filter((row) => labelOf(row) === label)

const callRowsOf = (record: readonly ReadEvent[], type: string, callId: string): ReadEvent[] =>
  rowsOf(record, type).filter((row) => callIdOf(row) === callId)

const summaryOf = (record: readonly ReadEvent[]): string =>
  record
    .filter((row) => (SHOWN as readonly string[]).includes(row.type))
    .map((row) => {
      const label = labelOf(row)
      return `${row.seq}:${row.type}${label === undefined ? '' : `[${label}]`}`
    })
    .join(', ')

const want = (args: {
  what: string
  got: number
  want: number
  record: readonly ReadEvent[]
}): void => {
  if (args.got === args.want) return
  throw new Error(
    `${args.what}: the record held ${args.got}, wanted ${args.want}\n${summaryOf(args.record)}`,
  )
}

const fail: (args: { what: string; record: readonly ReadEvent[] }) => never = (args) => {
  throw new Error(`${args.what}\n${summaryOf(args.record)}`)
}

const expectOpenGoalInFlight = async (ctx: HandoffContext): Promise<void> => {
  const record = await recordOf(ctx)
  want({
    what: 'bash dispatches while the gate is shut',
    got: callRowsOf(record, 'tool-dispatched', BASH_CALL).length,
    want: 1,
    record,
  })
  want({
    what: 'bash results while the gate is shut',
    got: callRowsOf(record, 'tool-result', BASH_CALL).length,
    want: 0,
    record,
  })
  want({ what: 'goal-set rows', got: rowsOf(record, 'goal-set').length, want: 1, record })
  want({ what: 'goal set nudges', got: nudgesLabelled(record, 'goal set').length, want: 1, record })
  want({
    what: 'goal continued nudges while the gate is shut',
    got: nudgesLabelled(record, 'goal continued').length,
    want: 0,
    record,
  })
  want({
    what: 'goal-completed rows while the gate is shut',
    got: rowsOf(record, 'goal-completed').length,
    want: 0,
    record,
  })
}

const assertTurnAfterCompletion = (record: readonly ReadEvent[]): void => {
  const starts = rowsOf(record, 'turn-started')
  const dispatch = callRowsOf(record, 'tool-dispatched', COMPLETE_CALL).at(0)
  if (dispatch === undefined) fail({ what: 'goal_complete never dispatched', record })
  const completing = starts.filter((row) => row.seq < dispatch.seq).at(-1)
  if (completing === undefined) fail({ what: 'no turn started before goal_complete', record })
  if (starts.at(-1)?.seq !== completing.seq) {
    fail({ what: 'a turn started after the turn that completed the goal', record })
  }
  const endings = rowsOf(record, 'turn-ended').filter(
    (row) => turnIdOf(row) === turnIdOf(completing),
  )
  want({ what: 'endings of the goal_complete turn', got: endings.length, want: 1, record })
  expect(endings[0]?.event as RecordEvent).toMatchObject({
    outcome: ETurnOutcome.Completed,
    by: ETurnEndedBy.Agent,
  })
}

const settleCore = async (ctx: HandoffContext): Promise<ReadEvent[]> => {
  await waitUntil({
    what: 'the goal to be completed',
    check: async () => rowsOf(await recordOf(ctx), 'goal-completed').length > 0,
    timeoutMs: 60_000,
  })
  await waitUntil({
    what: 'every started turn to end',
    check: async () => {
      const record = await recordOf(ctx)
      return rowsOf(record, 'turn-started').length === rowsOf(record, 'turn-ended').length
    },
    timeoutMs: 60_000,
  })
  await Bun.sleep(2_000)
  const record = await recordOf(ctx)
  const starts = rowsOf(record, 'turn-started')
  const ends = rowsOf(record, 'turn-ended')
  const completed = rowsOf(record, 'goal-completed')
  const continued = nudgesLabelled(record, 'goal continued')
  want({ what: 'goal-set rows', got: rowsOf(record, 'goal-set').length, want: 1, record })
  want({ what: 'goal-completed rows', got: completed.length, want: 1, record })
  want({ what: 'goal continued nudges', got: continued.length, want: 1, record })
  want({ what: 'turn starts', got: starts.length, want: ends.length, record })
  if ((continued[0]?.seq ?? 0) > (completed[0]?.seq ?? 0)) {
    fail({ what: 'the goal continued nudge arrived after goal_completed', record })
  }
  want({
    what: 'bash results',
    got: callRowsOf(record, 'tool-result', BASH_CALL).length,
    want: 1,
    record,
  })
  want({
    what: 'goal_complete results',
    got: callRowsOf(record, 'tool-result', COMPLETE_CALL).length,
    want: 1,
    record,
  })
  want({
    what: `assistant text "${TURN_TWO_TEXT}"`,
    got: rowsOf(record, 'assistant-said').filter((row) =>
      JSON.stringify(row.event).includes(TURN_TWO_TEXT),
    ).length,
    want: 1,
    record,
  })
  assertTurnAfterCompletion(record)
  return record
}

const settleCompleted = async (ctx: HandoffContext): Promise<void> => {
  const record = await settleCore(ctx)
  want({
    what: 'completed bash results',
    got: callRowsOf(record, 'tool-result', BASH_CALL).filter(isDoneResult).length,
    want: 1,
    record,
  })
}

describeHandoff({
  name: 'an open goal continues exactly once after the goal turn survives a handoff',
  prompt: PROMPT,
  knobs: KNOBS,

  takeOverScripts({ sessionId }) {
    return {
      [sessionId]: [
        { text: TURN_ONE_TEXT },
        {
          calls: [{ callId: COMPLETE_CALL, name: 'goal_complete', input: { summary: 'shipped' } }],
        },
        { text: TURN_TWO_TEXT },
      ],
    }
  },

  async start(ctx): Promise<HostProcess> {
    const started = ctx.path('started')
    const runs = ctx.path('runs')
    const gate = ctx.gate('gate')
    const bash = `touch ${started}; echo run >> ${runs}; cat ${gate}; echo done`
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              {
                callId: BASH_CALL,
                name: 'bash',
                input: { description: 'gated goal work', command: bash },
              },
            ],
          },
          { text: TURN_ONE_TEXT },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the gated bash call to be dispatched',
      check: async () => callRowsOf(await recordOf(ctx), 'tool-dispatched', BASH_CALL).length === 1,
    })
    await ctx.waitFor('started', 30_000)
    return hostA
  },

  async inFlight(ctx) {
    await expectOpenGoalInFlight(ctx)
  },

  async release(ctx) {
    await ctx.release('gate')
  },

  settled: settleCompleted,

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    const record = await settleCore(ctx)
    const results = callRowsOf(record, 'tool-result', BASH_CALL)
    const first = results[0]
    if (first === undefined) fail({ what: 'no bash result after the pod restart', record })
    const reported = (first.event as { interrupted?: boolean }).interrupted === true
    if (!reported) fail({ what: 'the bash result did not report an interruption', record })
    want({
      what: 'completed bash results after the pod restart',
      got: results.filter(isDoneResult).length,
      want: 0,
      record,
    })
  },
})
