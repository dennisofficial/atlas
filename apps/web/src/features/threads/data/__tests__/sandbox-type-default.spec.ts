import { describe, expect, it } from 'bun:test'

import { ESandboxType } from '@dltech/atlas-core'
import { SANDBOX_TYPE_SETTING_KEY } from '@dltech/atlas-client/settings'
import { EConfigLayer, encodeSettingValue, type LayeredSettingLayer } from '@dltech/atlas-wire/web'

import {
  sandboxTypeDefaultOf,
  sandboxTypeOfChoice,
  toggledSandboxTypeChoiceOf,
} from '../sandbox-type-default'

const projectLayer = (): LayeredSettingLayer => ({
  layer: EConfigLayer.Project,
  owner: { id: 'proj-1', name: 'atlas' },
  values: [
    {
      key: SANDBOX_TYPE_SETTING_KEY,
      value: encodeSettingValue(ESandboxType.Performance),
      overriddenBy: null,
    },
  ],
})

describe('sandboxTypeDefaultOf', () => {
  it('takes the project default once the layers load', () => {
    expect(sandboxTypeDefaultOf({ layers: [projectLayer()], personal: ESandboxType.Vm })).toBe(
      ESandboxType.Performance,
    )
  })

  it('falls back to the account default while the layers load', () => {
    expect(sandboxTypeDefaultOf({ layers: undefined, personal: ESandboxType.Performance })).toBe(
      ESandboxType.Performance,
    )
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
        ],
        personal: ESandboxType.Vm,
      }),
    ).toBe(ESandboxType.Performance)
  })
})

describe('sandboxTypeOfChoice', () => {
  it('uses the operator toggle for the project it was made on', () => {
    expect(
      sandboxTypeOfChoice({
        choice: { projectId: 'proj-1', type: ESandboxType.Performance },
        projectId: 'proj-1',
        fallback: ESandboxType.Vm,
      }),
    ).toBe(ESandboxType.Performance)
  })

  it('goes back to the project default when the project changes', () => {
    expect(
      sandboxTypeOfChoice({
        choice: { projectId: 'proj-1', type: ESandboxType.Performance },
        projectId: 'proj-2',
        fallback: ESandboxType.Vm,
      }),
    ).toBe(ESandboxType.Vm)
  })

  it('uses the default until the operator toggles', () => {
    expect(
      sandboxTypeOfChoice({
        choice: null,
        projectId: null,
        fallback: ESandboxType.Performance,
      }),
    ).toBe(ESandboxType.Performance)
  })
})

describe('toggledSandboxTypeChoiceOf', () => {
  it('toggles the type and remembers the project it belongs to', () => {
    expect(toggledSandboxTypeChoiceOf({ projectId: 'proj-1', current: ESandboxType.Vm })).toEqual({
      projectId: 'proj-1',
      type: ESandboxType.Performance,
    })
    expect(
      toggledSandboxTypeChoiceOf({ projectId: null, current: ESandboxType.Performance }),
    ).toEqual({ projectId: null, type: ESandboxType.Vm })
  })
})
