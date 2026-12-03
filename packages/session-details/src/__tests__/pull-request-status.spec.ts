import { describe, expect, it } from 'bun:test'

import { ECheckCountTone, pullRequestStatusOf } from '../pull-request-status'

describe('pullRequestStatusOf', () => {
  it('reads a merged pull request with its check counts', () => {
    const status = pullRequestStatusOf({
      state: 'merged',
      checksRunning: 0,
      checksPassed: 14,
      checksFailed: 0,
    })
    expect(status.state).toBe('merged')
    expect(status.checks).toEqual([
      { text: '0 running', tone: ECheckCountTone.Muted },
      { text: '14 passed', tone: ECheckCountTone.Passed },
      { text: '0 failed', tone: ECheckCountTone.Muted },
    ])
    expect(status.checksLabel).toBe('0 running, 14 passed, 0 failed')
  })

  it('marks running and failed checks', () => {
    const status = pullRequestStatusOf({
      state: 'open',
      checksRunning: 2,
      checksPassed: 3,
      checksFailed: 1,
    })
    expect(status.checks.map((part) => part.tone)).toEqual([
      ECheckCountTone.Running,
      ECheckCountTone.Passed,
      ECheckCountTone.Failed,
    ])
  })

  it('says the state is unknown and shows no checks when nothing is known', () => {
    const status = pullRequestStatusOf({
      state: undefined,
      checksRunning: undefined,
      checksPassed: undefined,
      checksFailed: undefined,
    })
    expect(status).toEqual({ state: 'State unknown', checks: [], checksLabel: undefined })
  })

  it('flags incomplete counts and keeps passed muted', () => {
    const status = pullRequestStatusOf({
      state: 'open',
      checksRunning: undefined,
      checksPassed: 5,
      checksFailed: 0,
    })
    expect(status.checks).toEqual([
      { text: '5 passed', tone: ECheckCountTone.Muted },
      { text: '0 failed', tone: ECheckCountTone.Muted },
      { text: 'Checks incomplete', tone: ECheckCountTone.Muted },
    ])
    expect(status.checksLabel).toBe('unknown running, 5 passed, 0 failed')
  })
})
