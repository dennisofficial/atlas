import { describe, expect, it } from 'bun:test'

import { ATLAS_SETTINGS, ESettingId } from '../../registry'
import { ESettingsLayer } from '../../layers'
import { resolveSettings } from '../../resolve'
import { encodeSettingValue } from '../setting-codec'
import {
  isProjectSettingKey,
  isRetiredSettingKey,
  PROJECT_SETTING_REGISTRY,
  validateCloudSetting,
  validateProjectSetting,
} from '../settings-registry'

const STORED_KEY = 'quality.enabled'

describe('a stored quality.enabled setting from before the review was removed', () => {
  it('still validates as a cloud setting, so reads and rewrites ignore it', () => {
    expect(validateCloudSetting({ key: STORED_KEY, stored: encodeSettingValue(true) }).ok).toBe(
      true,
    )
    expect(
      validateCloudSetting({ key: 'quality.policies.srp', stored: encodeSettingValue(false) }).ok,
    ).toBe(true)
  })

  it('is accepted by project and group validation, so old rows can be set or reset', () => {
    for (const key of [STORED_KEY, 'quality.policies.srp']) {
      expect(isRetiredSettingKey(key)).toBe(true)
      expect(isProjectSettingKey(key)).toBe(true)
      expect(validateProjectSetting({ key, stored: encodeSettingValue(true) }).ok).toBe(true)
      expect(validateProjectSetting({ key, stored: 'not json' }).ok).toBe(true)
    }
    expect(isProjectSettingKey('quality.other')).toBe(false)
  })

  it('is no longer a registered setting or a settings row', () => {
    expect(PROJECT_SETTING_REGISTRY.has(STORED_KEY)).toBe(false)
    expect(ATLAS_SETTINGS.some((definition) => String(definition.id) === STORED_KEY)).toBe(false)
  })

  it('sets nothing when a cloud layer still holds it, and the rest of the layer resolves', () => {
    const resolution = resolveSettings({
      definitions: ATLAS_SETTINGS,
      layers: [
        {
          layer: ESettingsLayer.Cloud,
          origin: 'cloud',
          values: { [STORED_KEY]: true, [ESettingId.GrillingCeremony]: true },
        },
      ],
    })

    expect(resolution.settings.has(STORED_KEY)).toBe(false)
    expect(resolution.settings.get(ESettingId.GrillingCeremony)?.value).toBe(true)
  })
})
