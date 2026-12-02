import { describe, expect, it } from 'bun:test'

import { DEFAULT_SANDBOX_TYPE, ESandboxType } from '@dltech/atlas-core'
import {
  decodeSettingValue,
  EConfigLayer,
  encodeSettingValue,
  type LayeredSettingLayer,
} from '@dltech/atlas-wire/web'

import {
  inheritedSandboxTypeOf,
  ownSandboxTypeOf,
  sandboxTypeHintOf,
  sandboxTypeLabelOf,
  sandboxTypeOfLayers,
  sandboxTypeSettingValuesOf,
  SANDBOX_TYPE_OPTIONS,
  SANDBOX_TYPE_SETTING_KEY,
  SANDBOX_TYPE_TITLE,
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
})
