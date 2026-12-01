import { describe, expect, it } from 'bun:test'

import {
  FIT_VIEW,
  MAX_SCALE,
  clampView,
  panBy,
  wheelFactorOf,
  zoomAt,
  zoomLabelOf,
} from '../image-zoom-model'

const bounds = { stageWidth: 800, stageHeight: 600, imageWidth: 800, imageHeight: 400 }

describe('zoomAt', () => {
  it('keeps the point under the cursor in place', () => {
    const view = zoomAt({ view: FIT_VIEW, scale: 2, at: { x: 100, y: 50 }, bounds })
    expect(view).toEqual({ scale: 2, x: -100, y: -50 })
  })

  it('zooms about the centre without moving the image', () => {
    expect(zoomAt({ view: FIT_VIEW, scale: 3, at: { x: 0, y: 0 }, bounds })).toEqual({
      scale: 3,
      x: 0,
      y: 0,
    })
  })

  it('never zooms out past fit or in past the maximum', () => {
    const zoomed = { scale: 2, x: -100, y: -50 }
    expect(zoomAt({ view: zoomed, scale: 0.2, at: { x: 0, y: 0 }, bounds })).toEqual(FIT_VIEW)
    expect(zoomAt({ view: zoomed, scale: 99, at: { x: 0, y: 0 }, bounds }).scale).toBe(MAX_SCALE)
  })
})

describe('panBy', () => {
  it('stays put at fit', () => {
    expect(panBy({ view: FIT_VIEW, by: { x: 50, y: 50 }, bounds })).toEqual(FIT_VIEW)
  })

  it('stops each edge at the stage edge', () => {
    const view = panBy({ view: { scale: 2, x: 0, y: 0 }, by: { x: 9999, y: -9999 }, bounds })
    expect(view).toEqual({ scale: 2, x: 400, y: -100 })
  })

  it('does not pan an axis that still fits the stage', () => {
    const narrow = { ...bounds, imageHeight: 200 }
    expect(panBy({ view: { scale: 2, x: 0, y: 0 }, by: { x: 0, y: 80 }, bounds: narrow }).y).toBe(0)
  })
})

describe('clampView', () => {
  it('snaps back to fit at scale 1', () => {
    expect(clampView({ view: { scale: 1, x: 30, y: 30 }, bounds })).toEqual(FIT_VIEW)
  })
})

describe('wheelFactorOf', () => {
  it('zooms in on a wheel up and out on a wheel down', () => {
    expect(wheelFactorOf({ deltaY: -100, pinch: false })).toBeGreaterThan(1)
    expect(wheelFactorOf({ deltaY: 100, pinch: false })).toBeLessThan(1)
  })

  it('takes a trackpad pinch faster than a wheel', () => {
    expect(wheelFactorOf({ deltaY: -10, pinch: true })).toBeGreaterThan(
      wheelFactorOf({ deltaY: -10, pinch: false }),
    )
  })
})

describe('zoomLabelOf', () => {
  it('names the scale as a percentage of fit', () => {
    expect(zoomLabelOf({ scale: 2.5, x: 0, y: 0 })).toBe('250%')
  })
})
