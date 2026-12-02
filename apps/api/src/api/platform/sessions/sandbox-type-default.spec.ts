import { describe, expect, it } from 'bun:test'

import { encodeSettingValue, ESandboxType } from '@dltech/atlas-core'

import { SESSION_SANDBOX_TYPE_KEY, sandboxTypeOfCreate } from './sandbox-type-default'

const settingsWith = (stored: string): ReadonlyMap<string, string> =>
  new Map([[SESSION_SANDBOX_TYPE_KEY, encodeSettingValue(stored)]])

describe('sandboxTypeOfCreate', () => {
  it('takes the type the client asked for over the project setting', () => {
    expect(
      sandboxTypeOfCreate({
        asked: ESandboxType.Vm,
        settings: settingsWith(ESandboxType.Performance),
      }),
    ).toBe(ESandboxType.Vm)
  })

  it('uses the layered project setting when the client asks for nothing', () => {
    expect(
      sandboxTypeOfCreate({ asked: undefined, settings: settingsWith(ESandboxType.Performance) }),
    ).toBe(ESandboxType.Performance)
  })

  it('falls back to a vm when no layer sets a type', () => {
    expect(sandboxTypeOfCreate({ asked: undefined, settings: new Map() })).toBe(ESandboxType.Vm)
  })

  it('falls back to a vm when the stored value is not a sandbox type', () => {
    expect(sandboxTypeOfCreate({ asked: undefined, settings: settingsWith('dedicated') })).toBe(
      ESandboxType.Vm,
    )
  })
})
