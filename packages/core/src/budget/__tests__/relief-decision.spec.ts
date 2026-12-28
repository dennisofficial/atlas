import { describe, expect, it } from 'bun:test'

import { log } from '../../assembly/__tests__/log-fixture'
import type { EventDraft } from '../../events/body'
import type { Event } from '../../events/envelope'
import { toCallId } from '../../events/ids'
import {
  CONTEXT_NUDGE_LIFETIME_STEPS,
  contextLastReminderText,
  contextNudgeText,
  contextReminderText,
  subAgentNudgeText,
} from '../context-nudge'
import { EContextThreadKind } from '../context-thread-kind'
import {
  EReliefDecision,
  EReliefTrigger,
  FORCED_RETRY_GROWTH_TOKENS,
  type ReliefFailures,
  reliefDecisionOf,
} from '../relief-decision'
import type { ReliefPolicy } from '../relief-policy'
import { ROTATE_CONTEXT_TOOL_NAME } from '../rotate-request'

const WINDOW = 1_000_000

const TOKENS = { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 }

const WITH_TOKENS: ReliefPolicy = { atPercent: 85, tokens: TOKENS }

const PERCENT_ONLY: ReliefPolicy = { atPercent: 85 }

const quiet = log([{ type: 'user-said', text: 'go' }])

const request = (callId: string): EventDraft[] => [
  {
    type: 'tool-called',
    callId: toCallId(callId),
    name: ROTATE_CONTEXT_TOOL_NAME,
    input: { instructions: 'keep the diff' },
    ordinal: 0,
  },
  { type: 'tool-result', callId: toCallId(callId), name: ROTATE_CONTEXT_TOOL_NAME, output: 'ok' },
]

const nudged: EventDraft = {
  type: 'nudge',
  text: 'large',
  lifetimeSteps: CONTEXT_NUDGE_LIFETIME_STEPS,
  contextTokens: 310_000,
}

const decide = (args: {
  events?: readonly Event[]
  used: number | null
  policy?: ReliefPolicy
  threadKind?: EContextThreadKind
  failures?: ReliefFailures
  allowNudge?: boolean
}) =>
  reliefDecisionOf({
    events: args.events ?? quiet,
    used: args.used,
    window: WINDOW,
    policy: args.policy ?? WITH_TOKENS,
    threadKind: args.threadKind ?? EContextThreadKind.TopLevel,
    failures: args.failures ?? {},
    allowNudge: args.allowNudge ?? true,
  })

describe('reliefDecisionOf', () => {
  it('holds under every threshold', () => {
    expect(decide({ used: 100_000 })).toEqual({ kind: EReliefDecision.Hold })
  })

  it('rotates on the agent request first, whatever the size', () => {
    expect(decide({ events: log(request('call-1')), used: 10 })).toEqual({
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Self,
      callId: toCallId('call-1'),
      instructions: 'keep the diff',
    })
  })

  it('does not retry a refused request', () => {
    expect(
      decide({
        events: log(request('call-1')),
        used: 10,
        failures: { requestCallId: toCallId('call-1') },
      }),
    ).toEqual({ kind: EReliefDecision.Hold })
  })

  it('ignores a request that a rotation already consumed', () => {
    const events = log([...request('call-1'), { type: 'rotated', handoff: 'the brief' }])
    expect(decide({ events, used: 10 })).toEqual({ kind: EReliefDecision.Hold })
  })

  it('forces a rotation at the hard threshold', () => {
    expect(decide({ used: 500_000 })).toEqual({
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Forced,
    })
  })

  it('retries a refused forced rotation only after the context grew', () => {
    const failures = { forcedAtTokens: 520_000 }
    expect(decide({ used: 520_000 + FORCED_RETRY_GROWTH_TOKENS - 1, failures }).kind).toBe(
      EReliefDecision.Hold,
    )
    expect(decide({ used: 520_000 + FORCED_RETRY_GROWTH_TOKENS, failures })).toEqual({
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Forced,
    })
  })

  it('rotates on the percent when no token policy applies', () => {
    expect(decide({ used: 850_000, policy: PERCENT_ONLY })).toEqual({
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Auto,
    })
    expect(decide({ used: 840_000, policy: PERCENT_ONLY }).kind).toBe(EReliefDecision.Hold)
  })

  it('rotates on the percent under a smaller window', () => {
    const choice = reliefDecisionOf({
      events: quiet,
      used: 180_000,
      window: 200_000,
      policy: WITH_TOKENS,
      threadKind: EContextThreadKind.TopLevel,
      failures: {},
      allowNudge: true,
    })
    expect(choice).toEqual({ kind: EReliefDecision.Rotate, trigger: EReliefTrigger.Auto })
  })

  it('nudges between the soft and the hard threshold', () => {
    expect(decide({ used: 300_000 })).toEqual({
      kind: EReliefDecision.Nudge,
      contextTokens: 300_000,
      thresholdTokens: 300_000,
      text: contextNudgeText(300_000),
    })
  })

  it('nudges a sub-agent with the text for a sub-agent', () => {
    expect(decide({ used: 300_000, threadKind: EContextThreadKind.SubAgent })).toEqual({
      kind: EReliefDecision.Nudge,
      contextTokens: 300_000,
      thresholdTokens: 300_000,
      text: subAgentNudgeText(300_000),
    })
  })

  it('holds between the nudge and the reminder', () => {
    expect(decide({ events: log([nudged]), used: 390_000 }).kind).toBe(EReliefDecision.Hold)
  })

  it('reminds a nudged thread halfway to the hard threshold', () => {
    expect(decide({ events: log([nudged]), used: 400_000 })).toEqual({
      kind: EReliefDecision.Nudge,
      contextTokens: 400_000,
      thresholdTokens: 400_000,
      text: contextReminderText({ contextTokens: 400_000, rotateAtTokens: 500_000 }),
    })
  })

  it('reminds a reminded thread a last time before the hard threshold', () => {
    const events = log([nudged, { ...nudged, contextTokens: 400_000 }])
    expect(decide({ events, used: 449_999 }).kind).toBe(EReliefDecision.Hold)
    expect(decide({ events, used: 450_000 })).toEqual({
      kind: EReliefDecision.Nudge,
      contextTokens: 450_000,
      thresholdTokens: 450_000,
      text: contextLastReminderText({ contextTokens: 450_000, rotateAtTokens: 500_000 }),
    })
  })

  it('nudges again after a rotation', () => {
    const events = log([nudged, { type: 'rotated', handoff: 'the brief' }])
    expect(decide({ events, used: 400_000 }).kind).toBe(EReliefDecision.Nudge)
  })

  it('does not nudge at or above the hard threshold after a refused forced rotation', () => {
    expect(decide({ used: 510_000, failures: { forcedAtTokens: 500_000 } }).kind).toBe(
      EReliefDecision.Hold,
    )
  })

  it('does not fall back to the percentage while a refused forced rotation backs off', () => {
    expect(decide({ used: 900_000, failures: { forcedAtTokens: 880_000 } }).kind).toBe(
      EReliefDecision.Hold,
    )
  })

  it('retries a refused forced rotation once the context grew enough, even above the percentage', () => {
    const used = 880_000 + FORCED_RETRY_GROWTH_TOKENS
    expect(decide({ used, failures: { forcedAtTokens: 880_000 } })).toEqual({
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Forced,
    })
  })

  it('nudges above the soft threshold when the hard one is off', () => {
    const policy = { atPercent: 85, tokens: { nudgeAtTokens: 300_000, rotateAtTokens: 0 } }
    expect(decide({ used: 700_000, policy })).toEqual({
      kind: EReliefDecision.Nudge,
      contextTokens: 700_000,
      thresholdTokens: 300_000,
      text: contextNudgeText(700_000),
    })
  })

  it('does not nudge when the soft threshold is off', () => {
    const policy = { atPercent: 85, tokens: { nudgeAtTokens: 0, rotateAtTokens: 500_000 } }
    expect(decide({ used: 400_000, policy }).kind).toBe(EReliefDecision.Hold)
  })

  it('does not nudge at a turn end', () => {
    expect(decide({ used: 400_000, allowNudge: false }).kind).toBe(EReliefDecision.Hold)
  })

  it('holds on an unknown reading', () => {
    expect(decide({ used: null }).kind).toBe(EReliefDecision.Hold)
  })

  it('holds a main thread above every threshold when the rotation toggle is off', () => {
    const policy = { ...WITH_TOKENS, rotateEnabled: false }

    expect(decide({ used: 880_000, policy }).kind).toBe(EReliefDecision.Hold)
    expect(decide({ used: 880_000, policy, failures: { forcedAtTokens: 700_000 } }).kind).toBe(
      EReliefDecision.Hold,
    )
  })

  it('still rotates a sub-agent when the rotation toggle is off', () => {
    const policy = { ...WITH_TOKENS, rotateEnabled: false }

    expect(
      decide({ used: 600_000, policy, threadKind: EContextThreadKind.SubAgent }),
    ).toMatchObject({
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Forced,
    })
  })

  it('still takes the agent request when the rotation toggle is off', () => {
    const policy = { ...WITH_TOKENS, rotateEnabled: false }

    expect(decide({ events: log(request('call-2')), used: 10, policy })).toMatchObject({
      kind: EReliefDecision.Rotate,
      trigger: EReliefTrigger.Self,
    })
  })
})
