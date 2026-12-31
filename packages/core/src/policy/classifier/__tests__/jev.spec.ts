import { describe, expect, it } from 'bun:test'

import { JEV_LOOP_KEY, JEV_LOOP_START_KEY, jevLoopQuestions } from '../jev'

describe('jevLoopQuestions', () => {
  const steps = [
    { seq: 12, line: 'agent: deploying again' },
    { seq: 14, line: 'result: 200 OK' },
  ]

  it('asks whether it is looping and where the loop began', () => {
    const questions = jevLoopQuestions({ steps })
    expect(Object.keys(questions).sort()).toEqual([JEV_LOOP_KEY, JEV_LOOP_START_KEY].sort())
    expect(questions[JEV_LOOP_KEY]?.type).toBe('noul')

    const start = questions[JEV_LOOP_START_KEY]
    expect(start?.type).toBe('choice')
    if (start?.type !== 'choice') return
    expect(Object.keys(start.criteria)).toEqual(['12', '14'])
    expect(start.instructions).toContain('earliest step')
  })

  it('names the difference between a loop and honest iteration', () => {
    expect(jevLoopQuestions({ steps })[JEV_LOOP_KEY]?.instructions).toContain(
      'progress, not a loop',
    )
  })
})
