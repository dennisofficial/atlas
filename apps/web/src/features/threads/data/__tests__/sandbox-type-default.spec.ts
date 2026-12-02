import { describe, expect, it } from 'bun:test'

import { ESandboxType } from '@dltech/atlas-core'
import { SANDBOX_TYPE_SETTING_KEY } from '@dltech/atlas-client/settings'
import { EConfigLayer, encodeSettingValue, type LayeredSettingLayer } from '@dltech/atlas-wire/web'

import { sandboxTypeDefaultOf } from '../sandbox-type-default'

const projectLayer = (type: ESandboxType): LayeredSettingLayer => ({
  layer: EConfigLayer.Project,
  owner: { id: 'proj-1', name: 'atlas' },
  values: [{ key: SANDBOX_TYPE_SETTING_KEY, value: encodeSettingValue(type), overriddenBy: null }],
})

describe('sandboxTypeDefaultOf', () => {
  it('takes the personal type when no project is selected', () => {
    expect(sandboxTypeDefaultOf({ layers: undefined, personal: ESandboxType.Performance })).toBe(
      ESandboxType.Performance,
    )
  })

  it('stays unresolved until the personal settings load', () => {
    expect(sandboxTypeDefaultOf({ layers: undefined, personal: undefined })).toBeUndefined()
  })

  it('takes the project default once the layers load', () => {
    expect(
      sandboxTypeDefaultOf({ layers: [projectLayer(ESandboxType.Vm)], personal: undefined }),
    ).toBe(ESandboxType.Vm)
  })

  it('takes the type the account layer sets when the project sets none', () => {
    expect(
      sandboxTypeDefaultOf({
        layers: [
          {
            layer: EConfigLayer.Personal,
            owner: { id: null, name: 'Personal' },
            values: [
              {
                key: SANDBOX_TYPE_SETTING_KEY,
                value: encodeSettingValue(ESandboxType.Performance),
                overriddenBy: null,
              },
            ],
          },
          {
            layer: EConfigLayer.Project,
            owner: { id: 'proj-1', name: 'atlas' },
            values: [],
          },
        ],
        personal: undefined,
      }),
    ).toBe(ESandboxType.Performance)
  })
})
