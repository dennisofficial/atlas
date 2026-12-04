import { describe, expect, it } from 'bun:test'

import { ESettingPage, ESettingStorage } from '../../definition'
import { ATLAS_SETTINGS, ESettingId } from '../../registry'
import { ESettingKind } from '../../value'
import { CLOUD_SETTING_REGISTRY, validateProjectSetting } from '../settings-registry'
import { encodeSettingValue } from '../setting-codec'

const DROPPED_FROM_ACCOUNT: ReadonlySet<string> = new Set([ESettingId.WebSearchBackend])

const accountSettings = ATLAS_SETTINGS.filter(
  (definition) =>
    !DROPPED_FROM_ACCOUNT.has(definition.id) &&
    definition.storage !== ESettingStorage.Local &&
    definition.kind !== ESettingKind.Secret &&
    definition.page !== ESettingPage.Hidden,
)

describe('the account settings registry', () => {
  it('holds every setting row a settings page reads', () => {
    const missing = accountSettings
      .map((definition) => definition.id)
      .filter((id) => !CLOUD_SETTING_REGISTRY.has(id))
    expect(missing).toEqual([])
  })

  it('lets a project set the advisor model, effort and fast mode', () => {
    for (const [key, value] of [
      ['model.advisorModel', 'anthropic/claude-sonnet-5'],
      ['model.advisorEffort', 'high'],
      ['model.advisorFast', true],
    ] as const) {
      expect(validateProjectSetting({ key, stored: encodeSettingValue(value) })).toEqual({
        ok: true,
      })
    }
  })
})
