import { describe, expect, test } from 'bun:test'

import {
  DEFAULT_PROFILE_ID,
  DEFAULT_PROFILE_PARTITION,
  partitionOfProfile,
  profileIdOf,
  validProfileId,
} from '../pane-profile.js'

const UUID = '3f7c1a0e-9b2d-4c5f-8a61-2de4c7b09f13'

describe('validProfileId', () => {
  test('accepts the default profile and a lowercase uuid v4', () => {
    expect(validProfileId('default')).toBe(true)
    expect(validProfileId(UUID)).toBe(true)
  })

  test('refuses an id that is not a uuid v4, so it never names a partition', () => {
    expect(validProfileId(undefined)).toBe(false)
    expect(validProfileId('')).toBe(false)
    expect(validProfileId(7)).toBe(false)
    expect(validProfileId('Default')).toBe(false)
    expect(validProfileId(UUID.toUpperCase())).toBe(false)
    expect(validProfileId('3f7c1a0e-9b2d-1c5f-8a61-2de4c7b09f13')).toBe(false)
    expect(validProfileId('3f7c1a0e-9b2d-4c5f-7a61-2de4c7b09f13')).toBe(false)
    expect(validProfileId(`${UUID}-2`)).toBe(false)
  })
})

describe('profileIdOf', () => {
  test('treats an absent id as the default profile a released web build sends', () => {
    expect(profileIdOf(undefined)).toBe(DEFAULT_PROFILE_ID)
    expect(profileIdOf('')).toBe(DEFAULT_PROFILE_ID)
    expect(profileIdOf(null)).toBe(DEFAULT_PROFILE_ID)
  })

  test('keeps an id it can partition and falls back on one it cannot', () => {
    expect(profileIdOf(UUID)).toBe(UUID)
    expect(profileIdOf('default')).toBe('default')
    expect(profileIdOf('not a uuid')).toBe(DEFAULT_PROFILE_ID)
  })
})

describe('partitionOfProfile', () => {
  test('keeps the shared spike partition for the default profile', () => {
    expect(partitionOfProfile(DEFAULT_PROFILE_ID)).toBe(DEFAULT_PROFILE_PARTITION)
    expect(partitionOfProfile(undefined)).toBe(DEFAULT_PROFILE_PARTITION)
    expect(DEFAULT_PROFILE_PARTITION).toBe('persist:spike')
  })

  test('names one partition per profile', () => {
    expect(partitionOfProfile(UUID)).toBe(`persist:atlas-${UUID}`)
  })
})
