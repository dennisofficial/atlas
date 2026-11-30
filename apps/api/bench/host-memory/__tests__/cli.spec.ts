import { describe, expect, it } from 'bun:test'

import { parseArgs } from '../cli'
import { ELimit } from '../limits'
import { EBenchPlugins, pluginKnobsOf } from '../plugins'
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

  it('reads the checkpoint seed mode', () => {
    expect(parseArgs([]).checkpoint).toEqual({ kind: 'none' })
    expect(parseArgs(['--checkpoint=fresh']).checkpoint).toEqual({ kind: 'fresh' })
    expect(parseArgs(['--checkpoint=stale:40']).checkpoint).toEqual({ kind: 'stale', behind: 40 })
    expect(() => parseArgs(['--checkpoint=old'])).toThrow()
  })

  it('runs the production plugins unless told otherwise', () => {
    expect(parseArgs([]).plugins).toBe(EBenchPlugins.Prod)
    expect(parseArgs(['--plugins=none']).plugins).toBe(EBenchPlugins.None)
    expect(() => parseArgs(['--plugins=some'])).toThrow('unknown --plugins')
  })

  it('registers the plugins on the rig host only for the production set', () => {
    expect(pluginKnobsOf(EBenchPlugins.Prod).plugins).toBe(true)
    expect(pluginKnobsOf(EBenchPlugins.None)).toEqual({})
  })
})
