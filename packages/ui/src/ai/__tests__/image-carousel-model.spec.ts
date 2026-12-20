import { describe, expect, it } from 'bun:test'

import {
  canStep,
  counterLabelOf,
  keyDeltaOf,
  shownPathOf,
  steppedIndex,
  swipeDeltaOf,
} from '../image-carousel-model'

describe('image carousel model', () => {
  it('steps within the gallery and stops at both ends', () => {
    expect(steppedIndex({ index: 1, count: 3, delta: 1 })).toBe(2)
    expect(steppedIndex({ index: 2, count: 3, delta: 1 })).toBe(2)
    expect(steppedIndex({ index: 0, count: 3, delta: -1 })).toBe(0)
    expect(canStep({ index: 0, count: 3, delta: -1 })).toBe(false)
    expect(canStep({ index: 0, count: 3, delta: 1 })).toBe(true)
  })

  it('labels the position only when there is more than one image', () => {
    expect(counterLabelOf({ index: 2, count: 20 })).toBe('3 / 20')
    expect(counterLabelOf({ index: 0, count: 1 })).toBeNull()
  })

  it('splits a shown path so the file name stays whole', () => {
    expect(shownPathOf({ alt: 'Variant A', path: '/work/mocks/a.png' })).toEqual({
      folder: '/work/mocks/',
      file: 'a.png',
    })
    expect(shownPathOf({ alt: 'Plot', path: 'plot.png' })).toEqual({ folder: '', file: 'plot.png' })
  })

  it('shows no path when there is none or it repeats the name', () => {
    expect(shownPathOf({ alt: 'shot.png' })).toBeNull()
    expect(shownPathOf({ alt: 'shot.png', path: ' ' })).toBeNull()
    expect(shownPathOf({ alt: 'shot.png', path: 'shot.png' })).toBeNull()
  })

  it('maps the arrow keys to a step', () => {
    expect(keyDeltaOf('ArrowLeft')).toBe(-1)
    expect(keyDeltaOf('ArrowRight')).toBe(1)
    expect(keyDeltaOf('Enter')).toBe(0)
  })

  it('pages on a horizontal swipe past the threshold while not zoomed', () => {
    expect(swipeDeltaOf({ dx: -80, dy: 10, zoomed: false })).toBe(1)
    expect(swipeDeltaOf({ dx: 80, dy: 10, zoomed: false })).toBe(-1)
    expect(swipeDeltaOf({ dx: -30, dy: 0, zoomed: false })).toBe(0)
    expect(swipeDeltaOf({ dx: -80, dy: 120, zoomed: false })).toBe(0)
    expect(swipeDeltaOf({ dx: -80, dy: 0, zoomed: true })).toBe(0)
  })
})
