import { describe, expect, it } from 'bun:test'

import { CREW_AGENT_TYPES } from '../../core'
import { CrewFragment } from '../fragment'

describe('the crew fragment', () => {
  const text = new CrewFragment().text()

  it('names all built-in types without embedding their contracts', () => {
    for (const type of CREW_AGENT_TYPES) {
      expect(text).toContain(`${type.name}: ${type.whenToUse}`)
      expect(text).not.toContain(type.contract)
    }
    expect(text).toContain('Only the brief')
    expect(text).toContain('references/agents.md')
  })

  it('explains group wakes, including early exceptions', () => {
    expect(text).toContain('one response')
    expect(text).toContain('when the last finishes')
    expect(text).toContain('Failure or operator stop wakes you immediately')
    expect(text).toContain('Teammates never join')
  })

  it('reserves worktrees for an explicit request or requirement', () => {
    expect(text).toContain('only when requested or required')
    expect(text).toContain('references/worktrees.md')
  })
})
