import { mock } from 'bun:test'

import type * as SettingsParts from '../settings-parts'

const MODULE = '../settings-parts'

export const mockSettingsParts = async (
  stubs: Partial<Record<keyof typeof SettingsParts, unknown>>,
) => {
  const real = { ...(await import('../settings-parts')) }
  mock.module(MODULE, () => ({ ...real, ...stubs }))
  return () => {
    mock.module(MODULE, () => real)
  }
}
