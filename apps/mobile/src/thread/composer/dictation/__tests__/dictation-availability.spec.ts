import { describe, expect, it } from 'bun:test'

import { memorySyncKv } from '../../../../storage/sync-kv'
import { composerDictationOf } from '../composer-dictation'
import {
  dictationAvailabilityCacheOf,
  initialDictationAvailabilityOf,
} from '../dictation-availability-cache'

describe('dictationAvailabilityCacheOf', () => {
  it('has no cache before a user signs in', () => {
    expect(dictationAvailabilityCacheOf({ kv: memorySyncKv(), userId: undefined })).toBeUndefined()
  })

  it('reads back the availability an earlier launch wrote', () => {
    const kv = memorySyncKv()
    dictationAvailabilityCacheOf({ kv, userId: 'u1' })?.write({ available: true })
    expect(dictationAvailabilityCacheOf({ kv, userId: 'u1' })?.read()).toEqual({ available: true })
  })

  it('keeps each user apart', () => {
    const kv = memorySyncKv()
    dictationAvailabilityCacheOf({ kv, userId: 'u1' })?.write({ available: true })
    expect(dictationAvailabilityCacheOf({ kv, userId: 'u2' })?.read()).toBeUndefined()
  })

  it('forgets the availability when the warm store is cleared on sign-out', () => {
    const kv = memorySyncKv()
    dictationAvailabilityCacheOf({ kv, userId: 'u1' })?.write({ available: true })
    kv.clear()
    expect(dictationAvailabilityCacheOf({ kv, userId: 'u1' })?.read()).toBeUndefined()
  })
})

describe('initialDictationAvailabilityOf', () => {
  it('starts unavailable without a cache', () => {
    expect(initialDictationAvailabilityOf(undefined)).toBe(false)
  })

  it('starts unavailable from a cold cache', () => {
    expect(
      initialDictationAvailabilityOf(
        dictationAvailabilityCacheOf({ kv: memorySyncKv(), userId: 'u1' }),
      ),
    ).toBe(false)
  })

  it('starts from the warm value', () => {
    const kv = memorySyncKv()
    const cache = dictationAvailabilityCacheOf({ kv, userId: 'u1' })
    cache?.write({ available: true })
    expect(initialDictationAvailabilityOf(cache)).toBe(true)
  })
})

describe('composerDictationOf', () => {
  const idle = { active: false, label: 'mic' }

  it('hides the mic when dictation is unavailable', () => {
    expect(composerDictationOf({ available: false, dictation: idle })).toBeUndefined()
  })

  it('shows the mic when dictation is available', () => {
    expect(composerDictationOf({ available: true, dictation: idle })).toBe(idle)
  })

  it('keeps a running dictation visible so it can be stopped', () => {
    const active = { active: true, label: 'mic' }
    expect(composerDictationOf({ available: false, dictation: active })).toBe(active)
  })
})
