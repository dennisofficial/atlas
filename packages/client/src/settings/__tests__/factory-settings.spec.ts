import { describe, expect, it } from 'bun:test'

import { EMergePolicy, FACTORY_MERGE_POLICY_SETTING } from '@dltech/atlas-core'

import { factorySettingsChanges, factorySettingsFrom } from '../factory-settings'

describe('the merge policy that a new factory starts with', () => {
  it('ships as the operator merges', () => {
    expect(factorySettingsFrom(new Map())).toEqual({ mergePolicy: EMergePolicy.Manual })
  })

  it('saves only a change', () => {
    const saved = { mergePolicy: EMergePolicy.Manual }

    expect(factorySettingsChanges({ saved, draft: saved })).toEqual({})
    expect(
      factorySettingsChanges({ saved, draft: { mergePolicy: EMergePolicy.WhenGreen } }),
    ).toEqual({ [FACTORY_MERGE_POLICY_SETTING]: EMergePolicy.WhenGreen })
  })
})
