import { describe, expect, it } from 'bun:test'

import { DEFAULT_SANDBOX_TYPE, ESandboxType } from '@dltech/atlas-core'
import {
  decodeSettingValue,
  EConfigLayer,
  encodeSettingValue,
  type LayeredSettingLayer,
} from '@dltech/atlas-wire/web'

import { ESettingsScopeKind } from '../scope-navigation'
import type { ISandboxOwner } from '../sandbox-sources'
import { EValueSourceState } from '../value-source'
import {
  inheritedSandboxTypeOf,
  NO_SANDBOX_TYPE_SELECTION,
  ownSandboxTypeOf,
  sandboxTypeHintOf,
  sandboxTypeLabelOf,
  sandboxTypeOfLayers,
  sandboxTypeSentOf,
  sandboxTypeSettingValuesOf,
  sandboxTypeShownOf,
  sandboxTypeSourceOf,
  SANDBOX_TYPE_DEFAULT_HINT,
  SANDBOX_TYPE_DEFAULT_LABEL,
  SANDBOX_TYPE_OPTIONS,
  SANDBOX_TYPE_SETTING_KEY,
  SANDBOX_TYPE_TITLE,
  toggledSandboxSelectionOf,
  toggledSandboxTypeOf,
} from '../sandbox-type'

const layer = ({
  layer: name,
  type,
}: {
  layer: EConfigLayer
  type: string
}): LayeredSettingLayer => ({
  layer: name,
  owner: { id: null, name },
  values: [{ key: SANDBOX_TYPE_SETTING_KEY, value: encodeSettingValue(type), overriddenBy: null }],
})

describe('sandboxTypeOfLayers', () => {
  it('takes the highest layer that sets the type', () => {
    expect(
      sandboxTypeOfLayers([
        layer({ layer: EConfigLayer.Personal, type: ESandboxType.Performance }),
        layer({ layer: EConfigLayer.Group, type: ESandboxType.Vm }),
        layer({ layer: EConfigLayer.Project, type: ESandboxType.Performance }),
      ]),
    ).toBe(ESandboxType.Performance)
    expect(
      sandboxTypeOfLayers([
        layer({ layer: EConfigLayer.Personal, type: ESandboxType.Performance }),
        layer({ layer: EConfigLayer.Group, type: ESandboxType.Vm }),
      ]),
    ).toBe(ESandboxType.Vm)
  })

  it('falls back to the default when no layer sets it', () => {
    expect(sandboxTypeOfLayers([])).toBe(DEFAULT_SANDBOX_TYPE)
    expect(
      sandboxTypeOfLayers([
        {
          layer: EConfigLayer.Project,
          owner: { id: 'p1', name: 'project' },
          values: [{ key: 'sandbox.diskGb', value: encodeSettingValue(60), overriddenBy: null }],
        },
      ]),
    ).toBe(DEFAULT_SANDBOX_TYPE)
  })

  it('falls back to the default for a value it does not know', () => {
    expect(sandboxTypeOfLayers([layer({ layer: EConfigLayer.Project, type: 'turbo' })])).toBe(
      DEFAULT_SANDBOX_TYPE,
    )
  })
})

describe('inheritedSandboxTypeOf', () => {
  it('reads the layers below the own one', () => {
    expect(
      inheritedSandboxTypeOf({
        own: EConfigLayer.Project,
        layers: [
          layer({ layer: EConfigLayer.Personal, type: ESandboxType.Performance }),
          layer({ layer: EConfigLayer.Group, type: ESandboxType.Vm }),
          layer({ layer: EConfigLayer.Project, type: ESandboxType.Performance }),
        ],
      }),
    ).toBe(ESandboxType.Vm)
  })

  it('falls back to the default when no lower layer sets it', () => {
    expect(
      inheritedSandboxTypeOf({
        own: EConfigLayer.Group,
        layers: [layer({ layer: EConfigLayer.Group, type: ESandboxType.Performance })],
      }),
    ).toBe(DEFAULT_SANDBOX_TYPE)
  })
})

describe('own sandbox type', () => {
  it('reads a stored type', () => {
    expect(
      ownSandboxTypeOf(
        new Map([
          [SANDBOX_TYPE_SETTING_KEY, decodeSettingValue(encodeSettingValue('performance'))],
        ]),
      ),
    ).toBe(ESandboxType.Performance)
  })

  it('reports a missing or unknown value as inheriting', () => {
    expect(ownSandboxTypeOf(new Map())).toBeNull()
    expect(
      ownSandboxTypeOf(new Map([[SANDBOX_TYPE_SETTING_KEY, decodeSettingValue('turbo')]])),
    ).toBeNull()
  })

  it('encodes a type and clears it when inherited', () => {
    expect(sandboxTypeSettingValuesOf(ESandboxType.Performance)).toEqual({
      [SANDBOX_TYPE_SETTING_KEY]: encodeSettingValue(ESandboxType.Performance),
    })
    expect(sandboxTypeSettingValuesOf(null)).toEqual({ [SANDBOX_TYPE_SETTING_KEY]: null })
  })
})

describe('sandbox type copy', () => {
  it('labels and toggles between the two types', () => {
    expect(sandboxTypeLabelOf(ESandboxType.Vm)).toBe('VM')
    expect(sandboxTypeLabelOf(ESandboxType.Performance)).toBe('Performance')
    expect(toggledSandboxTypeOf(ESandboxType.Vm)).toBe(ESandboxType.Performance)
    expect(toggledSandboxTypeOf(ESandboxType.Performance)).toBe(ESandboxType.Vm)
  })

  it('explains each type without a middle dot', () => {
    expect(sandboxTypeHintOf(ESandboxType.Vm)).toContain('shared cores')
    expect(sandboxTypeHintOf(ESandboxType.Performance)).toContain('dedicated cores')
    expect(sandboxTypeHintOf(ESandboxType.Performance)).not.toContain('\u00b7')
    expect(sandboxTypeHintOf(ESandboxType.Vm)).not.toContain('\u00b7')
  })

  it('offers the VM first and names the setting title', () => {
    expect(SANDBOX_TYPE_OPTIONS.map((option) => option.value)).toEqual([
      ESandboxType.Vm,
      ESandboxType.Performance,
    ])
    expect(SANDBOX_TYPE_OPTIONS.map((option) => option.label)).toEqual(['VM', 'Performance'])
    expect(SANDBOX_TYPE_TITLE).toBe('Instance type')
  })

  it('names the unresolved default', () => {
    expect(SANDBOX_TYPE_DEFAULT_LABEL).toBe('Default')
    expect(SANDBOX_TYPE_DEFAULT_HINT).toBe('Project default')
  })
})

describe('the sandbox type selection', () => {
  const shown = (args: {
    selection: Parameters<typeof sandboxTypeShownOf>[0]['selection']
    projectId: string | null
    resolvedDefault?: ESandboxType | undefined
  }) => sandboxTypeShownOf({ resolvedDefault: undefined, ...args })

  it('shows and sends nothing while the default is unresolved', () => {
    expect(shown({ selection: NO_SANDBOX_TYPE_SELECTION, projectId: null })).toBeUndefined()
    expect(
      sandboxTypeSentOf({ selection: NO_SANDBOX_TYPE_SELECTION, projectId: 'proj-1' }),
    ).toBeUndefined()
  })

  it('shows the resolved default and still sends nothing', () => {
    expect(
      shown({
        selection: NO_SANDBOX_TYPE_SELECTION,
        projectId: 'proj-1',
        resolvedDefault: ESandboxType.Performance,
      }),
    ).toBe(ESandboxType.Performance)
    expect(
      sandboxTypeSentOf({ selection: NO_SANDBOX_TYPE_SELECTION, projectId: 'proj-1' }),
    ).toBeUndefined()
  })

  it('shows and sends the choice made for the current project', () => {
    const selection = { chosen: ESandboxType.Performance, chosenFor: 'proj-1' }
    expect(
      shown({
        selection,
        projectId: 'proj-1',
        resolvedDefault: ESandboxType.Vm,
      }),
    ).toBe(ESandboxType.Performance)
    expect(sandboxTypeSentOf({ selection, projectId: 'proj-1' })).toBe(ESandboxType.Performance)
  })

  it('drops the choice when the project changes', () => {
    const selection = { chosen: ESandboxType.Performance, chosenFor: 'proj-1' }
    expect(
      shown({
        selection,
        projectId: 'proj-2',
        resolvedDefault: ESandboxType.Vm,
      }),
    ).toBe(ESandboxType.Vm)
    expect(sandboxTypeSentOf({ selection, projectId: 'proj-2' })).toBeUndefined()
  })

  it('toggles from unresolved to performance and remembers the project', () => {
    expect(toggledSandboxSelectionOf({ shown: undefined, projectId: null })).toEqual({
      chosen: ESandboxType.Performance,
      chosenFor: null,
    })
    expect(
      toggledSandboxSelectionOf({ shown: ESandboxType.Performance, projectId: 'proj-1' }),
    ).toEqual({ chosen: ESandboxType.Vm, chosenFor: 'proj-1' })
  })
})

describe('sandboxTypeSourceOf', () => {
  const owner: ISandboxOwner = {
    layer: EConfigLayer.Project,
    name: 'atlas',
    scope: { kind: ESettingsScopeKind.Project, projectId: 'prj_1' },
    size: null,
    diskGb: null,
  }
  const typeEntry = (type: ESandboxType) => ({
    key: SANDBOX_TYPE_SETTING_KEY,
    value: encodeSettingValue(type),
    overriddenBy: null,
  })
  const chain: LayeredSettingLayer[] = [
    {
      layer: EConfigLayer.Personal,
      owner: { id: null, name: 'Personal' },
      values: [typeEntry(ESandboxType.Performance)],
    },
    {
      layer: EConfigLayer.Group,
      owner: { id: 'grp_1', name: 'Comp AI' },
      values: [],
    },
  ]

  it('inherits the performance type from the personal layer', () => {
    const { source, inherited, ownType } = sandboxTypeSourceOf({ layers: chain, own: owner })
    expect(ownType).toBeNull()
    expect(inherited).toBe(ESandboxType.Performance)
    expect(source.state).toBe(EValueSourceState.Inherited)
    expect(source.label).toBe('From Personal')
    expect(source.valueLabel).toBe('Performance')
  })

  it('marks the project type as set and names the layer it overrides', () => {
    const withProject: LayeredSettingLayer[] = [
      ...chain,
      layer({ layer: EConfigLayer.Project, type: ESandboxType.Vm }),
    ]
    const { source, ownType } = sandboxTypeSourceOf({ layers: withProject, own: owner })
    expect(ownType).toBe(ESandboxType.Vm)
    expect(source.state).toBe(EValueSourceState.Set)
    expect(source.detail).toBe('Overrides Personal (Performance)')
  })

  it('falls back to a vm when no layer sets a type', () => {
    const { source, inherited, ownType } = sandboxTypeSourceOf({ layers: [], own: owner })
    expect(ownType).toBeNull()
    expect(inherited).toBe(ESandboxType.Vm)
    expect(source.label).toBe('Default')
    expect(source.valueLabel).toBe('VM')
  })
})
