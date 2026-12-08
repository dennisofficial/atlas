import { describe, expect, it } from 'bun:test'

import { ETurnEndedBy, ETurnOutcome } from '../../record/turns'
import { ENotifyMoment } from '../moment'
import { owedTeammateFailureOf, teammateFailureReportOf } from '../teammate-failure'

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

const ended = {
  turnId: 'turn-7',
  outcome: ETurnOutcome.Failed,
  by: ETurnEndedBy.Agent,
  operatorTurn: false,
}

describe('owedTeammateFailureOf', () => {
  it('owes the relay of a failed turn the operator did not start', () => {
    expect(owedTeammateFailureOf(ended)).toEqual({
      turnId: 'turn-7',
      ending: { outcome: ETurnOutcome.Failed, by: ETurnEndedBy.Agent },
    })
  })

  it('owes the relay of a turn the host interrupted', () => {
    const interrupted = { ...ended, outcome: ETurnOutcome.Interrupted, by: ETurnEndedBy.Host }

    expect(owedTeammateFailureOf(interrupted)?.ending).toEqual({
      outcome: ETurnOutcome.Interrupted,
      by: ETurnEndedBy.Host,
    })
  })

  it('owes nothing for a completed or stopped turn', () => {
    expect(owedTeammateFailureOf({ ...ended, outcome: ETurnOutcome.Completed })).toBeNull()
    expect(owedTeammateFailureOf({ ...ended, outcome: ETurnOutcome.Stopped })).toBeNull()
  })

  it('owes nothing for an operator turn', () => {
    expect(owedTeammateFailureOf({ ...ended, operatorTurn: true })).toBeNull()
  })

  it('owes nothing for an ending recorded without notify facts or no ending at all', () => {
    const { operatorTurn: _, ...unrecorded } = ended

    expect(owedTeammateFailureOf(unrecorded)).toBeNull()
    expect(owedTeammateFailureOf(undefined)).toBeNull()
  })
})
