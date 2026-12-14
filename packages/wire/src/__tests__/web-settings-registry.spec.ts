import { describe, expect, it } from 'bun:test'

import {
  CLOUD_SETTING_REGISTRY,
  decodeModelFavourites,
  decodeSettingValue,
  encodeSettingValue,
  ESettingConsumer,
  validateCloudSetting,
} from '../web'

const stored = (value: unknown): string => encodeSettingValue(value)

describe('setting codec', () => {
  it('round-trips scalars', () => {
    for (const value of ['medium', 4, true, false, '']) {
      expect(decodeSettingValue(encodeSettingValue(value))).toBe(value)
    }
  })

  it('returns an unprefixed or non-scalar payload verbatim', () => {
    expect(decodeSettingValue('plain')).toBe('plain')
    expect(decodeSettingValue('atlas-setting:v1:{"a":1}')).toBe('atlas-setting:v1:{"a":1}')
    expect(decodeSettingValue('atlas-setting:v1:{oops')).toBe('atlas-setting:v1:{oops')
  })
})

describe('cloud setting registry', () => {
  it('passes a key it does not know', () => {
    expect(validateCloudSetting({ key: 'legacy.thing', stored: 'whatever' })).toEqual({ ok: true })
  })

  it('accepts and rejects harness values by kind', () => {
    const cases: Array<[string, unknown, boolean]> = [
      ['model.id', 'anthropic/claude-opus', true],
      ['model.id', '', true],
      ['model.id', 'claude-opus', false],
      ['model.id', 'anthropic/', false],
      ['model.id', '/claude-opus', false],
      ['model.id', 3, false],
      ['agents.subagentModel', 'openai/gpt-5', true],
      ['agents.subagentModel', '', true],
      ['agents.subagentModel', 'gpt-5', false],
      ['model.effort', 'xhigh', true],
      ['model.effort', 'extreme', false],
      ['sandbox.vcpus', 1, true],
      ['sandbox.vcpus', 2, true],
      ['sandbox.vcpus', 16, true],
      ['sandbox.vcpus', 32, true],
      ['sandbox.vcpus', 0, false],
      ['sandbox.vcpus', 3, false],
      ['sandbox.vcpus', 33, false],
      ['sandbox.vcpus', 34, false],
      ['sandbox.vcpus', 2.5, false],
      ['sandbox.memoryGb', 1, true],
      ['sandbox.memoryGb', 16, true],
      ['sandbox.memoryGb', 64, true],
      ['sandbox.memoryGb', 0, false],
      ['sandbox.memoryGb', 65, false],
      ['sandbox.memoryGb', 16.5, false],
      ['sandbox.memoryGb', '16', false],
      ['sandbox.diskGb', 20, true],
      ['sandbox.diskGb', 100, true],
      ['sandbox.diskGb', 0, false],
      ['sandbox.diskGb', 25, false],
      ['sandbox.diskGb', 120, false],
      ['sandbox.diskGb', '40', false],
      ['experimental.grillingCeremony', true, true],
      ['experimental.grillingCeremony', 'yes', false],
      ['model.favourites', '["a/b"]', true],
      ['model.favourites', '', true],
      ['model.favourites', 'a,b', false],
      ['model.favourites', 3, false],
      ['github.prEvents.verdictTiming', 'settled', true],
      ['github.prEvents.verdictTiming', 'later', false],
    ]
    for (const [key, value, ok] of cases) {
      expect(validateCloudSetting({ key, stored: stored(value) }).ok).toBe(ok)
    }
  })

  it('accepts and rejects web-only values by kind', () => {
    const cases: Array<[string, unknown, boolean]> = [
      ['web.appearance.fileIcons', 'color', true],
      ['web.appearance.fileIcons', 'rainbow', false],
      ['web.appearance.theme', 'system', true],
      ['web.notifications.quietFrom', '22:00', true],
      ['web.notifications.quietFrom', '22:30', false],
      ['web.notifications.quietTo', '24:00', false],
      ['web.notifications.event.finished.push', false, true],
      ['web.notifications.event.finished.push', 'no', false],
      ['speech.voice', 'harper', true],
      ['speech.voice', 'barry', false],
      ['speech.rate', '1.5', true],
      ['speech.rate', '3', false],
    ]
    for (const [key, value, ok] of cases) {
      expect(validateCloudSetting({ key, stored: stored(value) }).ok).toBe(ok)
    }
  })

  it('accepts pinned models only as a json array of strings', () => {
    const cases: Array<[string, boolean]> = [
      ['[]', true],
      ['["anthropic/claude-opus-4-7","openai/gpt-5"]', true],
      ['[1]', false],
      ['{"a":1}', false],
      ['not json', false],
    ]
    for (const [value, ok] of cases) {
      expect(validateCloudSetting({ key: 'model.favourites', stored: stored(value) }).ok).toBe(ok)
    }
  })

  it('parses pinned models and falls back to an empty list', () => {
    expect(decodeModelFavourites('["a/b","c/d"]')).toEqual(['a/b', 'c/d'])
    expect(decodeModelFavourites(undefined)).toEqual([])
    expect(decodeModelFavourites('')).toEqual([])
    expect(decodeModelFavourites('nope')).toEqual([])
    expect(decodeModelFavourites('[1,"a/b"]')).toEqual([])
    expect(decodeModelFavourites(7)).toEqual([])
  })

  it('has 18 notification event keys and tags consumers', () => {
    const eventKeys = [...CLOUD_SETTING_REGISTRY.keys()].filter((key) =>
      key.startsWith('web.notifications.event.'),
    )
    expect(eventKeys).toHaveLength(18)
    expect(CLOUD_SETTING_REGISTRY.get('sandbox.vcpus')?.consumer).toBe(ESettingConsumer.Harness)
    expect(CLOUD_SETTING_REGISTRY.get('sandbox.memoryGb')?.consumer).toBe(ESettingConsumer.Harness)
    expect(CLOUD_SETTING_REGISTRY.get('sandbox.diskGb')?.consumer).toBe(ESettingConsumer.Harness)
    expect(CLOUD_SETTING_REGISTRY.get('github.prEvents.verdictTiming')?.consumer).toBe(
      ESettingConsumer.Api,
    )
    expect(CLOUD_SETTING_REGISTRY.get('web.appearance.theme')?.consumer).toBe(ESettingConsumer.None)
    expect(CLOUD_SETTING_REGISTRY.get('speech.voice')?.consumer).toBe(ESettingConsumer.None)
    expect(CLOUD_SETTING_REGISTRY.get('speech.rate')?.consumer).toBe(ESettingConsumer.None)
  })

  it('every fallback satisfies its own schema', () => {
    for (const entry of CLOUD_SETTING_REGISTRY.values()) {
      expect(entry.schema.safeParse(entry.fallback).success).toBe(true)
    }
  })
})
