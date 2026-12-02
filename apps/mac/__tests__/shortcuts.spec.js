import { describe, expect, test } from 'bun:test'

import { shouldSuppressShortcut, supplementalShortcutOf } from '../shortcuts.js'

const key = (fields) => ({ type: 'keyDown', ...fields })
const PLATFORMS = ['darwin', 'linux']

describe('supplementalShortcutOf', () => {
  test('cycles tabs on the control tab chords in both platforms', () => {
    for (const platform of PLATFORMS) {
      expect(supplementalShortcutOf({ input: key({ key: 'Tab', control: true }), platform })).toBe(
        'next-tab',
      )
      expect(
        supplementalShortcutOf({
          input: key({ key: 'Tab', control: true, shift: true }),
          platform,
        }),
      ).toBe('previous-tab')
    }
  })

  test('cycles tabs on the command option arrows on mac only', () => {
    const left = key({ key: 'ArrowLeft', meta: true, alt: true })
    const right = key({ key: 'ArrowRight', meta: true, alt: true })
    expect(supplementalShortcutOf({ input: left, platform: 'darwin' })).toBe('previous-tab')
    expect(supplementalShortcutOf({ input: right, platform: 'darwin' })).toBe('next-tab')
    expect(supplementalShortcutOf({ input: left, platform: 'linux' })).toBeUndefined()
    expect(supplementalShortcutOf({ input: right, platform: 'linux' })).toBeUndefined()
  })

  test('leaves the mac control option arrow to the page', () => {
    const controlLeft = key({ key: 'ArrowLeft', control: true, alt: true })
    const controlRight = key({ key: 'ArrowRight', control: true, alt: true })
    const both = key({ key: 'ArrowLeft', control: true, meta: true, alt: true })
    for (const input of [controlLeft, controlRight, both]) {
      expect(supplementalShortcutOf({ input, platform: 'darwin' })).toBeUndefined()
    }
  })

  test('stops the loading page on a plain escape', () => {
    for (const platform of PLATFORMS) {
      expect(supplementalShortcutOf({ input: key({ key: 'Escape' }), platform })).toBe('stop')
    }
  })

  test('leaves a modified escape to the page', () => {
    for (const platform of PLATFORMS) {
      expect(
        supplementalShortcutOf({ input: key({ key: 'Escape', shift: true }), platform }),
      ).toBeUndefined()
    }
  })

  test('leaves every menu accelerator and an ordinary keystroke alone', () => {
    const chords = [
      { key: 'w', meta: true },
      { key: 't', meta: true },
      { key: 'w', control: true },
      { key: 't', control: true },
      { key: 'r', meta: true },
      { key: 'q', meta: true },
      { key: 'Tab' },
      { key: 'a' },
    ]
    for (const platform of PLATFORMS) {
      for (const chord of chords) {
        expect(supplementalShortcutOf({ input: key(chord), platform })).toBeUndefined()
      }
    }
  })

  test('ignores key up, a repeat and a composing keystroke', () => {
    const tab = { key: 'Tab', control: true }
    for (const platform of PLATFORMS) {
      expect(
        supplementalShortcutOf({ input: key({ ...tab, type: 'keyUp' }), platform }),
      ).toBeUndefined()
      expect(
        supplementalShortcutOf({ input: key({ ...tab, isAutoRepeat: true }), platform }),
      ).toBeUndefined()
      expect(
        supplementalShortcutOf({ input: key({ ...tab, isComposing: true }), platform }),
      ).toBeUndefined()
    }
    expect(supplementalShortcutOf({})).toBeUndefined()
  })
})

describe('shouldSuppressShortcut', () => {
  test('suppresses a repeated close or new tab chord in either case', () => {
    const repeats = [
      { platform: 'darwin', chord: { key: 'w', meta: true } },
      { platform: 'darwin', chord: { key: 'W', meta: true } },
      { platform: 'darwin', chord: { code: 'KeyW', key: 'Unidentified', meta: true } },
      { platform: 'linux', chord: { key: 'w', control: true } },
      { platform: 'linux', chord: { key: 't', control: true } },
      { platform: 'linux', chord: { code: 'keyt', key: 'Unidentified', control: true } },
    ]
    for (const { platform, chord } of repeats) {
      expect(
        shouldSuppressShortcut({ input: key({ ...chord, isAutoRepeat: true }), platform }),
      ).toBe(true)
    }
  })

  test('leaves the mac control editing repeat and the linux meta repeat alone', () => {
    const untouched = [
      { platform: 'darwin', chord: { key: 'w', control: true } },
      { platform: 'darwin', chord: { key: 't', control: true } },
      { platform: 'linux', chord: { key: 'w', meta: true } },
      { platform: 'linux', chord: { key: 't', meta: true } },
    ]
    for (const { platform, chord } of untouched) {
      expect(
        shouldSuppressShortcut({ input: key({ ...chord, isAutoRepeat: true }), platform }),
      ).toBe(false)
    }
  })

  test('leaves the first press, a key up and ordinary text alone', () => {
    expect(
      shouldSuppressShortcut({ input: key({ key: 'w', meta: true }), platform: 'darwin' }),
    ).toBe(false)
    expect(
      shouldSuppressShortcut({
        input: key({ key: 'w', meta: true, isAutoRepeat: true, type: 'keyUp' }),
        platform: 'darwin',
      }),
    ).toBe(false)
    expect(
      shouldSuppressShortcut({ input: key({ key: 'w', isAutoRepeat: true }), platform: 'darwin' }),
    ).toBe(false)
  })

  test('leaves a destructive key with another modifier to the page', () => {
    const chords = [
      { key: 'w', meta: true, alt: true },
      { key: 't', meta: true, shift: true },
      { key: 'w', meta: true, control: true },
    ]
    for (const chord of chords) {
      expect(
        shouldSuppressShortcut({
          input: key({ ...chord, isAutoRepeat: true }),
          platform: 'darwin',
        }),
      ).toBe(false)
    }
  })

  test('ignores a composing keystroke and a missing input', () => {
    expect(
      shouldSuppressShortcut({
        input: key({ key: 'w', meta: true, isAutoRepeat: true, isComposing: true }),
        platform: 'darwin',
      }),
    ).toBe(false)
    expect(shouldSuppressShortcut({})).toBe(false)
  })
})
