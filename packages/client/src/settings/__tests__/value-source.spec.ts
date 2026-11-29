import { describe, expect, it } from 'bun:test'
import { EConfigLayer } from '@dltech/atlas-core'

import { ESettingsScopeKind, type TSettingsScopeRef } from '../scope-navigation'
import { EValueSourceState, valueSourceOf, type IValueSourceLayer } from '../value-source'

const personal: TSettingsScopeRef = { kind: ESettingsScopeKind.Personal }
const group: TSettingsScopeRef = { kind: ESettingsScopeKind.Group, groupId: 'grp_1' }
const project: TSettingsScopeRef = { kind: ESettingsScopeKind.Project, projectId: 'prj_1' }

const layersOf = (values: {
  personal: string | null
  group: string | null
  project: string | null
}): IValueSourceLayer[] => [
  {
    layer: EConfigLayer.Personal,
    name: 'Personal',
    scope: personal,
    valueLabel: values.personal,
  },
  { layer: EConfigLayer.Group, name: 'Comp AI', scope: group, valueLabel: values.group },
  { layer: EConfigLayer.Project, name: 'atlas', scope: project, valueLabel: values.project },
]

const sourceOf = (values: Parameters<typeof layersOf>[0]) =>
  valueSourceOf({
    current: EConfigLayer.Project,
    layers: layersOf(values),
    builtInLabel: '20 GB',
    page: 'sandbox',
  })

describe('valueSourceOf', () => {
  it('names the highest lower layer that holds a value as the source of an inherited value', () => {
    const source = sourceOf({ personal: '4 GB', group: '8 GB', project: null })
    expect(source.state).toBe(EValueSourceState.Inherited)
    expect(source.label).toBe('From Comp AI')
    expect(source.detail).toBe('Inherited, not set for atlas')
    expect(source.valueLabel).toBe('8 GB')
  })

  it('marks the winning layer and links every lower layer to the same page at its scope', () => {
    const { chain } = sourceOf({ personal: '4 GB', group: '8 GB', project: null })
    expect(chain.map((row) => [row.name, row.valueLabel, row.isWinner, row.href])).toEqual([
      ['Personal', '4 GB', false, '/settings/sandbox'],
      ['Comp AI', '8 GB', true, '/groups/grp_1/settings/sandbox'],
      ['atlas', 'inherits', false, null],
    ])
  })

  it('reports a layer without a value as not set', () => {
    const { chain } = sourceOf({ personal: '4 GB', group: null, project: null })
    expect(chain[1]?.valueLabel).toBe('not set')
    expect(chain[0]?.isWinner).toBe(true)
  })

  it('labels a value set at the current layer and names what it overrides', () => {
    const source = sourceOf({ personal: '4 GB', group: '8 GB', project: '40 GB' })
    expect(source.state).toBe(EValueSourceState.Set)
    expect(source.label).toBe('Set here')
    expect(source.detail).toBe('Overrides Comp AI (8 GB)')
    expect(source.valueLabel).toBe('40 GB')
    expect(source.chain.filter((row) => row.isWinner).map((row) => row.name)).toEqual(['atlas'])
    expect(source.chain.at(-1)?.isCurrent).toBe(true)
  })

  it('falls back to the built-in default when no layer holds a value', () => {
    const inherited = sourceOf({ personal: null, group: null, project: null })
    expect(inherited.label).toBe('Default')
    expect(inherited.valueLabel).toBe('20 GB')
    expect(inherited.chain[0]).toMatchObject({
      name: 'Default',
      valueLabel: '20 GB',
      isWinner: true,
    })

    const set = sourceOf({ personal: null, group: null, project: '40 GB' })
    expect(set.detail).toBe('Overrides the default (20 GB)')
    expect(set.chain.some((row) => row.name === 'Default')).toBe(false)
  })

  it('leaves the group out of the chain of a project without one', () => {
    const source = valueSourceOf({
      current: EConfigLayer.Project,
      layers: [
        layersOf({ personal: '4 GB', group: null, project: null })[0],
        layersOf({ personal: null, group: null, project: null })[2],
      ].flatMap((entry) => (entry === undefined ? [] : [entry])),
      builtInLabel: '20 GB',
      page: 'sandbox',
    })
    expect(source.chain.map((row) => row.name)).toEqual(['Personal', 'atlas'])
    expect(source.label).toBe('From Personal')
  })

  it('throws when the current layer is missing from the chain', () => {
    expect(() =>
      valueSourceOf({
        current: EConfigLayer.Group,
        layers: layersOf({ personal: null, group: null, project: null }).slice(2),
        builtInLabel: '20 GB',
        page: 'sandbox',
      }),
    ).toThrow()
  })
})
