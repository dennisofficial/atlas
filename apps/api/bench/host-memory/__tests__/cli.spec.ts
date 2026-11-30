import { describe, expect, it } from 'bun:test'

import { parseArgs } from '../cli'
import { ELimit } from '../limits'
import { specsOf } from '../plan'

describe('bench cli', () => {
  it('rejects an unknown limit', () => {
    expect(() => parseArgs(['--limits=huge'])).toThrow('unknown limit')
  })

  it('expands the matrix per limit, scenario and size', () => {
    const options = parseArgs([
      '--limits=none,prod',
      '--scenarios=A,B',
      '--a-sessions=1,10',
      '--lengths=0,2000',
    ])
    const specs = specsOf({ ...options, fixtures: [] })
    expect(specs).toHaveLength(2 * (2 + 2))
    expect(
      specs.filter((spec) => spec.limit === ELimit.Prod && spec.scenario === 'A'),
    ).toHaveLength(2)
    expect(specs.every((spec) => spec.scenario !== 'B' || spec.sessions === 1)).toBe(true)
  })

  it('holds sessions in A, B and C and releases them in E', () => {
    const options = parseArgs([
      '--limits=none',
      '--scenarios=A,B,C,E',
      '--a-sessions=1',
      '--lengths=0',
      '--c-sessions=2',
    ])
    const holdOf = (scenario: string) =>
      specsOf({ ...options, fixtures: [] }).find((spec) => spec.scenario === scenario)?.hold
    expect([holdOf('A'), holdOf('B'), holdOf('C'), holdOf('E')]).toEqual([true, true, true, false])
  })
})
