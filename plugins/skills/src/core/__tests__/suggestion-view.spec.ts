import { EContextSlot, EMessageOrigin } from '@dltech/atlas-core'
import {
  chainedOf,
  foldedViewOf,
  listedByContext,
  viewLogOf,
  visibleOf,
} from '@dltech/atlas-plugin-sdk/testing'
import { describe, expect, it } from 'bun:test'

import {
  SKILL_SUGGEST_AGENT_CHARS,
  SKILL_SUGGEST_OPERATOR_CHARS,
  skillSuggestionStateOf,
} from '../suggestion-context'
import {
  SKILL_SUGGESTION_VIEW,
  recordedSuggestionIn,
  skillSuggestionStateIn,
  skillSuggestionView,
  type SuggestionViewState,
} from '../suggestion-view'

const pool = [
  ...[1, 2, 3, 4, 5].map((round) => ({
    type: 'context-loaded',
    slot: 'skill-suggestion',
    key: 'latest',
    content: `suggestion ${round}`,
    ...(round % 2 === 0 ? { triggeredBy: `inbox:${round * 3}` } : {}),
  })),
  ...['review', 'ui-design', 'Atlas '].map((key) => ({
    type: 'context-loaded',
    slot: EContextSlot.Skill,
    key,
    content: 'body',
  })),
  { type: 'tool-called', callId: 'c1', name: 'skill', input: { name: 'Video' }, ordinal: 0 },
  { type: 'tool-called', callId: 'c2', name: 'bash', input: { command: 'ls' }, ordinal: 0 },
  { type: 'user-said', text: 'from a peer', via: EMessageOrigin.PeerAgent, inboxId: 700 },
  {
    type: 'assistant-said',
    parts: [
      { type: 'text', text: `reply ${'z'.repeat(1500)}` },
      { type: 'reasoning', text: 'x' },
    ],
  },
]

const foldOf = (log: Parameters<typeof foldedViewOf>[0]['log']) =>
  foldedViewOf<SuggestionViewState>({
    views: [skillSuggestionView],
    log,
    name: SKILL_SUGGESTION_VIEW,
  })

describe('the skill suggestion view', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    it(`reads the suggestion state the visible log gives, seed ${seed}`, () => {
      const log = viewLogOf({ seed, length: 140, pool, edits: seed > 3 })
      expect(skillSuggestionStateIn(foldOf(log))).toEqual(
        skillSuggestionStateOf({ events: listedByContext(log) }),
      )
    })

    it(`finds the recorded suggestion of a content as the visible log does, seed ${seed}`, () => {
      const log = viewLogOf({ seed, length: 140, pool, edits: seed > 3 })
      const state = foldOf(log)
      const visible = visibleOf(log)
      for (const round of [1, 2, 3, 4, 5]) {
        const content = `suggestion ${round}`
        const old = visible.findLast(
          (event) =>
            event.type === 'context-loaded' &&
            event.slot === 'skill-suggestion' &&
            event.content === content,
        )
        const seen = recordedSuggestionIn({ state, content })
        expect(seen?.id).toBe(old?.id)
        expect(seen?.seq).toBe(old?.seq)
      }
    })
  }

  it('reads a suggestion state for some of the generated logs, so the equivalence is not vacuous', () => {
    const seeds = Array.from({ length: 30 }, (_, index) => index + 1)
    const states = seeds.map((seed) =>
      skillSuggestionStateIn(foldOf(viewLogOf({ seed, length: 140, pool, edits: seed > 15 }))),
    )
    expect(states.filter((state) => state !== undefined).length).toBeGreaterThan(4)
    expect(states.filter((state) => state === undefined).length).toBeGreaterThan(0)
  })

  it('trims each turn and clips it past its cap with the cut end trimmed', () => {
    const log = chainedOf([
      { type: 'user-said', text: `  ${'o'.repeat(SKILL_SUGGEST_OPERATOR_CHARS - 2)} xy  ` },
      {
        type: 'assistant-said',
        parts: [{ type: 'text', text: `${'a'.repeat(SKILL_SUGGEST_AGENT_CHARS - 2)}  b` }],
      },
      {
        type: 'input-posted',
        inboxId: 4,
        kind: 'message',
        postedAt: '',
        message: { text: ` ${'p'.repeat(SKILL_SUGGEST_OPERATOR_CHARS)} ` },
      },
    ])
    const state = foldOf(log)
    expect(state.pending.pending.map((entry) => entry.message?.text)).toEqual([
      'p'.repeat(SKILL_SUGGEST_OPERATOR_CHARS),
    ])
    expect(skillSuggestionStateIn(state)?.turns).toEqual([
      {
        operator: `${'o'.repeat(SKILL_SUGGEST_OPERATOR_CHARS - 2)}…`,
        agent: `${'a'.repeat(SKILL_SUGGEST_AGENT_CHARS - 2)}…`,
      },
      { operator: 'p'.repeat(SKILL_SUGGEST_OPERATOR_CHARS), agent: undefined },
    ])
  })

  it('answers nothing for an empty log', () => {
    expect(skillSuggestionStateIn(skillSuggestionView.initial)).toBeUndefined()
  })
})
