import { DEFAULT_SANDBOX_TYPE, ESandboxType } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { resolvedSandboxTypeOf } from '../sandbox-type-choice'

describe('resolvedSandboxTypeOf', () => {
  it('uses the picked type over every default', () => {
    expect(
      resolvedSandboxTypeOf({
        chosen: ESandboxType.Vm,
        projectDefault: ESandboxType.Performance,
        personal: ESandboxType.Performance,
      }),
    ).toBe(ESandboxType.Vm)
  })

  it('uses the project default when nothing was picked', () => {
    expect(
      resolvedSandboxTypeOf({
        chosen: null,
        projectDefault: ESandboxType.Performance,
        personal: ESandboxType.Vm,
      }),
    ).toBe(ESandboxType.Performance)
  })

  it('uses the personal setting when there is no project', () => {
    expect(
      resolvedSandboxTypeOf({
        chosen: null,
        projectDefault: null,
        personal: ESandboxType.Performance,
      }),
    ).toBe(ESandboxType.Performance)
  })

  it('falls back to a vm', () => {
    expect(resolvedSandboxTypeOf({ chosen: null, projectDefault: null, personal: null })).toBe(
      DEFAULT_SANDBOX_TYPE,
    )
    expect(DEFAULT_SANDBOX_TYPE).toBe(ESandboxType.Vm)
  })
})
