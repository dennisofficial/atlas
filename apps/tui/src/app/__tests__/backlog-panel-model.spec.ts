import { describe, expect, test } from 'bun:test'

import {
  EBacklogActor,
  EBacklogEntryKind,
  EBacklogPullRequestState,
  EBacklogState,
} from '@dltech/atlas-core'
import type { BacklogItemView, BacklogReadOutput } from '@dltech/atlas-protocol'

import {
  BACKLOG_ANSWER_ELSEWHERE,
  backlogBlocksOf,
  backlogRowFactsOf,
} from '../backlog-panel-model'
import { backlogItemFixture, backlogReadFixture } from './backlog-fixture'

const NOW = Date.parse('2027-01-01T12:00:00.000Z')

const DECISION = {
  question: 'Drop the old path?',
  options: ['Drop it', 'Keep it'],
  recommended: 'Drop it',
  why: 'Nothing calls it',
  askedAt: '2027-01-01T10:00:00.000Z',
  askedBy: 'session-asker',
  answer: null,
}

const textOf = (read: BacklogReadOutput): string =>
  backlogBlocksOf({ ...read, now: NOW })
    .flatMap((block) => [block.heading, ...block.lines.map((line) => line.text)])
    .join('\n')

const blocksOf = (patch: Partial<BacklogItemView>): string =>
  textOf(backlogReadFixture({ item: backlogItemFixture(patch) }))

describe('the facts of a backlog row', () => {
  test('name the holder and the pull request', () => {
    const item = backlogItemFixture({
      sessionId: 'session-holder',
      holderTitle: 'Flake hunt',
      routineName: 'test health',
      pullRequest: { repo: 'acme/app', number: 7, state: EBacklogPullRequestState.Open },
    })

    expect(backlogRowFactsOf(item)).toEqual(['held by Flake hunt', 'acme/app#7'])
  })

  test('are empty for an item nobody holds', () => {
    expect(backlogRowFactsOf(backlogItemFixture({}))).toEqual([])
  })
})

describe('the detail of a backlog item', () => {
  test('offers the options of a waiting question and says where to answer', () => {
    const text = blocksOf({ state: EBacklogState.NeedsDecision, decision: DECISION })

    expect(text).toContain('Drop the old path?')
    expect(text).toContain('· Drop it  (recommended)')
    expect(text).toContain('· Keep it')
    expect(text).toContain(BACKLOG_ANSWER_ELSEWHERE)
  })

  test('shows the last answer in place of the options', () => {
    const text = blocksOf({
      state: EBacklogState.InProgress,
      decision: {
        ...DECISION,
        answer: { option: 'Keep it', text: 'for now', at: '2027-01-01T11:00:00.000Z' },
      },
    })

    expect(text).toContain('last answer')
    expect(text).toContain('Keep it. for now')
    expect(text).not.toContain(BACKLOG_ANSWER_ELSEWHERE)
    expect(text).not.toContain('(recommended)')
  })

  test('names the routine and the holder under the title', () => {
    const text = blocksOf({
      sessionId: 'session-holder',
      holderTitle: 'Flake hunt',
      routineName: 'test health',
    })

    expect(text).toContain('found · held by Flake hunt · test health')
  })

  test('leaves out the sections that have nothing', () => {
    const text = blocksOf({ evidence: '' })

    expect(text).not.toContain('evidence')
    expect(text).not.toContain('question')
    expect(text).not.toContain('sessions')
    expect(text).not.toContain('recent history')
  })

  test('lists the newest history first and keeps only the recent part', () => {
    const entries = Array.from({ length: 12 }, (_, index) => ({
      kind: EBacklogEntryKind.Edited,
      actor: EBacklogActor.Operator,
      sessionId: null,
      sessionTitle: null,
      note: `change ${index + 1}`,
      at: '2027-01-01T09:00:00.000Z',
    }))

    const history = backlogBlocksOf({
      ...backlogReadFixture({ entries }),
      now: NOW,
    }).find((block) => block.heading === 'recent history')

    expect(history?.lines).toHaveLength(8)
    expect(history?.lines[0]?.text).toBe('You edited change 12 · 3h ago')
  })

  test('says why an item was dropped', () => {
    const text = blocksOf({ state: EBacklogState.Dropped, reason: 'not a real bug' })

    expect(text).toContain('why it was dropped')
    expect(text.split('not a real bug')).toHaveLength(2)
  })
})
