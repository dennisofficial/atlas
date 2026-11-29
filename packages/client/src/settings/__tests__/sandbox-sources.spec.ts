import { describe, expect, it } from 'bun:test'
import { EConfigLayer, encodeSettingValue, type LayeredSettingLayer } from '@dltech/atlas-wire/web'

import { sandboxSourcesOf, sizeLabelOf, type ISandboxOwner } from '../sandbox-sources'
import { ESettingsScopeKind } from '../scope-navigation'
import { EValueSourceState } from '../value-source'

const entry = (key: string, value: number) => ({
  key,
  value: encodeSettingValue(value),
  overriddenBy: null,
})

const layers: LayeredSettingLayer[] = [
  {
    layer: EConfigLayer.Personal,
    owner: { id: null, name: 'Personal' },
    values: [entry('sandbox.vcpus', 4), entry('sandbox.memoryGb', 8), entry('sandbox.diskGb', 20)],
  },
  {
    layer: EConfigLayer.Group,
    owner: { id: 'grp_1', name: 'Comp AI' },
    values: [entry('sandbox.vcpus', 2), entry('sandbox.memoryGb', 4)],
  },
]

const project = (patch: Partial<ISandboxOwner>): ISandboxOwner => ({
  layer: EConfigLayer.Project,
  name: 'atlas',
  scope: { kind: ESettingsScopeKind.Project, projectId: 'prj_1' },
  size: null,
  diskGb: null,
  ...patch,
})

describe('sandboxSourcesOf', () => {
  it('takes the size pair from the group and the disk from personal when the project sets nothing', () => {
    const sources = sandboxSourcesOf({ layers, own: project({}) })
    expect(sources.size.label).toBe('From Comp AI')
    expect(sources.size.valueLabel).toBe('2 vCPU, 4 GB')
    expect(sources.disk.label).toBe('From Personal')
    expect(sources.disk.valueLabel).toBe('20 GB')
    expect(sources.inheritedSize).toEqual({ vcpus: 2, memoryGb: 4 })
    expect(sources.inheritedDiskGb).toBe(20)
  })

  it('marks a project disk as set and names the layer it overrides', () => {
    const sources = sandboxSourcesOf({ layers, own: project({ diskGb: 40 }) })
    expect(sources.disk.state).toBe(EValueSourceState.Set)
    expect(sources.disk.detail).toBe('Overrides Personal (20 GB)')
    expect(sources.size.state).toBe(EValueSourceState.Inherited)
  })

  it('reads the group page chain with personal below it', () => {
    const sources = sandboxSourcesOf({
      layers,
      own: {
        layer: EConfigLayer.Group,
        name: 'Comp AI',
        scope: { kind: ESettingsScopeKind.Group, groupId: 'grp_1' },
        size: { vcpus: 2, memoryGb: 4 },
        diskGb: null,
      },
    })
    expect(sources.size.chain.map((row) => row.name)).toEqual(['Personal', 'Comp AI'])
    expect(sources.disk.label).toBe('From Personal')
  })

  it('falls back to the defaults when nothing is set', () => {
    const sources = sandboxSourcesOf({ layers: [], own: project({}) })
    expect(sources.size.label).toBe('Default')
    expect(sources.inheritedDiskGb).toBe(20)
  })

  it('labels a size with the memory the shape implies when memory is unset', () => {
    expect(sizeLabelOf({ vcpus: 4, memoryGb: null })).toBe('4 vCPU, 8 GB')
  })
})
