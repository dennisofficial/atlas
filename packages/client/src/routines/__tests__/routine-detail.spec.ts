import { describe, expect, it } from 'bun:test'

import { ESessionStatus } from '@dltech/atlas-core'

import { routineCurrentRunOf, routineModelLineOf } from '../routine-detail'

const MODELS = [{ id: 'anthropic/claude-opus', label: 'Opus' }]
const NOW = Date.parse('2026-12-07T12:30:00Z')

describe('routineModelLineOf', () => {
  it('names the account default when the routine pins no model', () => {
    expect(
      routineModelLineOf({ routine: { model: null, effort: null, fast: null }, models: MODELS }),
    ).toEqual({
      label: 'Account default',
      details: [],
    })
  })

  it('uses the picker label, then the effort and fast', () => {
    expect(
      routineModelLineOf({
        routine: { model: 'anthropic/claude-opus', effort: 'high', fast: true },
        models: MODELS,
      }),
    ).toEqual({ label: 'Opus', details: ['high effort', 'fast'] })
  })

  it('falls back to the model id when the picker does not list it', () => {
    expect(
      routineModelLineOf({
        routine: { model: 'openai/gpt', effort: null, fast: false },
        models: MODELS,
      }).label,
    ).toBe('openai/gpt')
  })
})

describe('routineCurrentRunOf', () => {
  const routine = { lastRunAt: '2026-12-07T12:00:00Z', lastSessionId: 'ses-1' }

  it('shows the live last session with its start time', () => {
    expect(
      routineCurrentRunOf({
        routine,
        sessionState: ESessionStatus.Thinking,
        now: NOW,
        timeZone: 'UTC',
      }),
    ).toEqual({ sessionId: 'ses-1', startedLine: 'started 12:00, 30m ago' })
  })

  it('has no current run once the last session settled', () => {
    expect(
      routineCurrentRunOf({
        routine,
        sessionState: ESessionStatus.Idle,
        now: NOW,
        timeZone: 'UTC',
      }),
    ).toBeNull()
  })

  it('has no current run without a last session', () => {
    expect(
      routineCurrentRunOf({
        routine: { lastRunAt: null, lastSessionId: null },
        sessionState: ESessionStatus.Thinking,
        now: NOW,
        timeZone: 'UTC',
      }),
    ).toBeNull()
  })

  it('says running when the start time is unknown', () => {
    expect(
      routineCurrentRunOf({
        routine: { lastRunAt: null, lastSessionId: 'ses-2' },
        sessionState: ESessionStatus.Thinking,
        now: NOW,
        timeZone: 'UTC',
      }),
    ).toEqual({ sessionId: 'ses-2', startedLine: 'running' })
  })
})
