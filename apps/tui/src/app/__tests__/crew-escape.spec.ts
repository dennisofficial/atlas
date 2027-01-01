import { describe, expect, test } from 'bun:test'

import { crewEscapeOf, crewHintOf, ECrewEscape } from '../use-crew'

describe('the crew escape rule', () => {
  test('does nothing when no sub-agent is open', () => {
    expect(crewEscapeOf({ viewing: null, armed: null, stoppable: true })).toBe(ECrewEscape.Ignore)
  })

  test('walks back from a sub-agent that has ended', () => {
    expect(crewEscapeOf({ viewing: 'a1', armed: null, stoppable: false })).toBe(ECrewEscape.Back)
  })

  test('arms the stop on the first escape of a live sub-agent', () => {
    expect(crewEscapeOf({ viewing: 'a1', armed: null, stoppable: true })).toBe(ECrewEscape.Arm)
    expect(crewEscapeOf({ viewing: 'a1', armed: 'a2', stoppable: true })).toBe(ECrewEscape.Arm)
  })

  test('stops the sub-agent the second escape names', () => {
    expect(crewEscapeOf({ viewing: 'a1', armed: 'a1', stoppable: true })).toBe(ECrewEscape.Stop)
  })
})

describe('the keys shown over a sub-agent', () => {
  test('shows none when no sub-agent is open', () => {
    expect(crewHintOf({ viewing: null, stoppable: true, last: false })).toBeNull()
  })

  test('says that escape stops a live sub-agent, and which key leaves it', () => {
    expect(crewHintOf({ viewing: 'a1', stoppable: true, last: true })).toBe(
      'esc twice to stop   ctrl+g back to main agent',
    )
    expect(crewHintOf({ viewing: 'a1', stoppable: true, last: false })).toBe(
      'esc twice to stop   ctrl+g next sub-agent',
    )
  })

  test('says that escape leaves an ended sub-agent', () => {
    expect(crewHintOf({ viewing: 'a1', stoppable: false, last: true })).toBe(
      'esc back to main agent',
    )
  })
})
