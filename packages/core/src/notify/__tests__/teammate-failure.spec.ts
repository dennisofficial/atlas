import { describe, expect, it } from 'bun:test'

import { ENotifyMoment } from '../moment'
import { teammateFailureReportOf } from '../teammate-failure'

const base = {
  moment: ENotifyMoment.TurnFailed,
  operatorTurn: false,
  nested: true,
  spawnedBySessionId: 'parent-1',
  sessionId: 'mate-1',
  title: 'Fix login',
  turnId: 'turn-7',
}

describe('teammateFailureReportOf', () => {
  it('reports a failed non-operator turn of a nested teammate to its spawner', () => {
    expect(teammateFailureReportOf(base)).toEqual({
      text: 'Teammate Fix login stopped: its turn failed. Check it, then restart it or take over its work.',
      clientId: 'teammate-turn-failed:mate-1:turn-7',
    })
  })

  it('names the session when the teammate has no title', () => {
    expect(teammateFailureReportOf({ ...base, title: null })?.text).toStartWith(
      'Teammate session mate-1 stopped',
    )
  })

  it('reports nothing for a finished turn or a waiting park', () => {
    expect(teammateFailureReportOf({ ...base, moment: ENotifyMoment.TurnFinished })).toBeNull()
    expect(teammateFailureReportOf({ ...base, moment: ENotifyMoment.WaitingForYou })).toBeNull()
    expect(teammateFailureReportOf({ ...base, moment: null })).toBeNull()
  })

  it('reports nothing for an operator turn', () => {
    expect(teammateFailureReportOf({ ...base, operatorTurn: true })).toBeNull()
  })

  it('reports nothing for a session that is not a nested teammate', () => {
    expect(teammateFailureReportOf({ ...base, nested: false })).toBeNull()
    expect(teammateFailureReportOf({ ...base, spawnedBySessionId: null })).toBeNull()
  })
})
