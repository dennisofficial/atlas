import { describe, expect, it } from 'bun:test'

import { factoryRowLabelOf, factoryRowTrailingOf } from '../list/factory-row-words'

const NOW = Date.parse('2027-01-01T12:00:00.000Z')

const summary = {
  projectId: 'p1',
  projectName: 'Harbor',
  factory: { enabled: true },
  shipped: 0,
  inReview: 0,
  decisions: 0,
  nextRunAt: '2027-01-02T07:00:00.000Z',
  failedJobs: [],
  lastRuns: [],
}

const at = (over: Partial<typeof summary> | { factory: null }) =>
  factoryRowTrailingOf({ summary: { ...summary, ...over }, now: NOW, timeZone: 'UTC' })

describe('the right side of a project row', () => {
  it('is the next run of a factory that is on', () => {
    expect(at({})).toBe('Tomorrow at 07:00')
  })

  it('says paused when no job is scheduled', () => {
    expect(
      factoryRowTrailingOf({ summary: { ...summary, nextRunAt: null }, now: NOW, timeZone: 'UTC' }),
    ).toBe('Paused')
  })

  it('offers setup where there is no factory', () => {
    expect(at({ factory: null })).toBe('Set up')
  })

  it('says a factory is off', () => {
    expect(at({ factory: { enabled: false } })).toBe('Off')
  })
})

describe('the words VoiceOver reads for a row', () => {
  it('names the next run as one', () => {
    const label = factoryRowLabelOf({
      summary,
      line: '2 shipped',
      trailing: 'Tomorrow at 07:00',
    })
    expect(label).toBe('Harbor, 2 shipped, next run Tomorrow at 07:00')
  })

  it('counts the open questions', () => {
    const label = factoryRowLabelOf({
      summary: { ...summary, decisions: 2, factory: { enabled: false } },
      line: 'Off. Jobs and backlog are kept',
      trailing: 'Off',
    })
    expect(label).toBe('Harbor, 2 decisions waiting, Off. Jobs and backlog are kept, Off')
  })
})
