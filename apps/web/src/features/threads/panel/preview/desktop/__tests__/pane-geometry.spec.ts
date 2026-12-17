import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import type { PaneRect } from '../pane-command'
import {
  coveredOf,
  paneRadiusOf,
  paneViewportOf,
  samplePointsOf,
  sameRect,
  windowRectOf,
} from '../pane-geometry'

const elementWith = (rect: { left: number; top: number; width: number; height: number }) => {
  const element = document.createElement('div')
  element.getBoundingClientRect = () => ({
    ...rect,
    x: rect.left,
    y: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    toJSON: () => ({}),
  })
  return element
}

beforeAll(() => {
  registerDom()
})

afterAll(async () => {
  await unregisterDom()
})

describe('windowRectOf', () => {
  it('reads the rect in window coordinates with y growing down', () => {
    const element = elementWith({ left: 512, top: 64, width: 704, height: 832 })
    expect(windowRectOf(element)).toEqual({ x: 512, y: 64, width: 704, height: 832 })
  })

  it('keeps subpixel edges instead of rounding them', () => {
    const element = elementWith({ left: 512.25, top: 64.5, width: 703.5, height: 832.75 })
    expect(windowRectOf(element)).toEqual({ x: 512.25, y: 64.5, width: 703.5, height: 832.75 })
  })

  it('sends where a scrolled panel is on screen, not where it starts in the document', () => {
    const element = elementWith({ left: 0, top: 40, width: 800, height: 200 })
    document.body.style.height = '4000px'
    window.scrollTo(0, 1200)
    expect(window.scrollY).toBeGreaterThan(0)
    expect(windowRectOf(element)).toEqual({ x: 0, y: 40, width: 800, height: 200 })
    window.scrollTo(0, 0)
  })
})

describe('sameRect', () => {
  const rect: PaneRect = { x: 1, y: 2, width: 3, height: 4 }

  it('compares every edge exactly', () => {
    expect(sameRect(rect, { ...rect })).toBe(true)
    expect(sameRect(rect, { ...rect, y: 2.5 })).toBe(false)
    expect(sameRect(undefined, rect)).toBe(false)
  })
})

describe('paneViewportOf', () => {
  const rect: PaneRect = { x: 10, y: 20, width: 720, height: 450 }

  it('names the layout size of a slot that is drawn scaled', () => {
    expect(paneViewportOf({ rect, layout: { width: 1440, height: 900 } })).toEqual({
      width: 1440,
      height: 900,
    })
  })

  it('names nothing when the slot is drawn at its own size, give or take a subpixel', () => {
    expect(paneViewportOf({ rect, layout: { width: 720.25, height: 450 } })).toBeUndefined()
  })

  it('names nothing when the slot has no layout yet', () => {
    expect(paneViewportOf({ rect, layout: { width: 0, height: 0 } })).toBeUndefined()
  })
})

describe('paneRadiusOf', () => {
  const panel = (radius: number) => {
    const element = document.createElement('div')
    element.style.overflow = 'hidden'
    element.style.overflowY = 'hidden'
    element.style.borderBottomLeftRadius = `${radius}px`
    return element
  }

  it('reads the radius of the nearest ancestor that clips and rounds', () => {
    const card = panel(14)
    const stage = document.createElement('div')
    const slot = document.createElement('div')
    stage.append(slot)
    card.append(stage)
    document.body.append(card)
    expect(paneRadiusOf(slot)).toBe(14)
  })

  it('keeps a square device viewport square inside a rounded card', () => {
    const card = panel(14)
    const device = panel(0)
    device.dataset.slot = 'preview-stage-device'
    const slot = document.createElement('div')
    device.append(slot)
    card.append(device)
    document.body.append(card)
    expect(paneRadiusOf(slot)).toBe(0)
    card.remove()
  })

  it('reports square corners when no ancestor rounds them', () => {
    const plain = document.createElement('div')
    const slot = document.createElement('div')
    plain.append(slot)
    document.body.append(plain)
    expect(paneRadiusOf(slot)).toBe(0)
  })

  it('ignores a rounded ancestor that does not clip its children', () => {
    const card = panel(14)
    card.style.overflow = 'visible'
    card.style.overflowY = 'visible'
    const slot = document.createElement('div')
    card.append(slot)
    document.body.append(card)
    expect(paneRadiusOf(slot)).toBe(0)
  })
})

describe('samplePointsOf', () => {
  it('probes the centre and each corner, clear of a rounded card that clips the pane', () => {
    const points = samplePointsOf({ x: 10, y: 20, width: 100, height: 80 })
    expect(points).toEqual([
      { x: 60, y: 60 },
      { x: 34, y: 44 },
      { x: 86, y: 44 },
      { x: 34, y: 76 },
      { x: 86, y: 76 },
    ])
  })

  it('pulls the corner probes to the centre line of a narrow pane', () => {
    const points = samplePointsOf({ x: 0, y: 0, width: 20, height: 400 })
    expect(points.slice(1).every((point) => point.x === 10)).toBe(true)
  })

  it('has nothing to probe when the pane is too small to hold an inset', () => {
    expect(samplePointsOf({ x: 0, y: 0, width: 2, height: 800 })).toEqual([])
    expect(samplePointsOf({ x: 0, y: 0, width: 800, height: 0 })).toEqual([])
  })
})

describe('coveredOf', () => {
  const rect = { x: 0, y: 0, width: 100, height: 100 }

  it('is not covered while the app paints nothing over the pane', () => {
    const slot = document.createElement('div')
    expect(coveredOf({ slot, rect, topAt: () => null })).toBe(false)
    expect(coveredOf({ slot, rect, topAt: () => slot })).toBe(false)
    const child = document.createElement('span')
    slot.append(child)
    expect(coveredOf({ slot, rect, topAt: () => child })).toBe(false)
  })

  it('is covered when anything the app paints sits above the pane', () => {
    const dialog = document.createElement('div')
    const slot = document.createElement('div')
    document.body.append(dialog, slot)
    expect(coveredOf({ slot, rect, topAt: () => document.body })).toBe(true)
    expect(coveredOf({ slot, rect, topAt: () => dialog })).toBe(true)
  })
})
