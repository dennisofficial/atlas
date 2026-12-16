import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { floatingLayers } from '../browser-floats'

beforeAll(() => registerDom())
afterAll(async () => unregisterDom())
beforeEach(() => document.body.replaceChildren())

function box({
  parent,
  x = 100,
  y = 100,
  width = 60,
  height = 40,
}: {
  parent: HTMLElement
  x?: number
  y?: number
  width?: number
  height?: number
}) {
  const element = document.createElement('div')
  element.style.visibility = 'visible'
  element.getBoundingClientRect = () => ({
    x,
    y,
    width,
    height,
    left: x,
    top: y,
    bottom: y + height,
    right: x + width,
    toJSON: () => ({}),
  })
  parent.append(element)
  return element
}

function layout() {
  const app = box({ parent: document.body })
  app.setAttribute('data-app-root', '')
  const page = box({ parent: app })
  const slot = box({ parent: page, width: 500, height: 500 })
  return { app, page, slot }
}

describe('floating layers over native pages', () => {
  it('finds arbitrary portals and interactive children of transparent layers', () => {
    const { slot, app } = layout()
    const portal = box({ parent: document.body })
    portal.style.pointerEvents = 'none'
    expect(floatingLayers(slot).regions).toEqual([])
    const action = box({ parent: portal, x: 110, width: 30 })
    action.style.pointerEvents = 'auto'
    const container = box({ parent: app, height: 0 })
    box({ parent: container, x: 450 })
    expect(floatingLayers(slot).regions).toEqual([
      { x: 110, y: 100, width: 30, height: 40 },
      { x: 450, y: 100, width: 60, height: 40 },
    ])
  })

  it('paints an inert tooltip without claiming its children as click targets', () => {
    const { slot } = layout()
    const positioner = box({ parent: document.body })
    positioner.setAttribute('inert', '')
    box({ parent: positioner }).style.pointerEvents = 'auto'
    expect(floatingLayers(slot).regions).toEqual([])
  })

  it('ignores hidden, disjoint and exiting dialog layers and does not walk the page', () => {
    const { slot, page } = layout()
    box({ parent: page }).getBoundingClientRect = () => {
      throw new Error('read page content')
    }
    box({ parent: document.body, x: 600 })
    box({ parent: document.body }).style.opacity = '0'
    const portal = box({ parent: document.body })
    const dialog = box({ parent: portal })
    dialog.setAttribute('data-slot', 'dialog-content')
    dialog.setAttribute('data-closed', '')
    expect(floatingLayers(slot).regions).toBeUndefined()
  })
})
