import { describe, expect, test } from 'bun:test'

import { paneBoundsOf, placePane, showPane } from '../pane-view.js'

const RECT = { x: 512, y: 64, width: 704, height: 832 }

describe('paneBoundsOf', () => {
  test('keeps a pane in a square panel exactly where the slot is', () => {
    expect(paneBoundsOf({ rect: RECT, radius: 0 })).toEqual({
      cover: RECT,
      clip: { x: 0, y: 0, width: 704, height: 832 },
      content: { x: 0, y: 0, width: 704, height: 832 },
      radius: 0,
    })
  })

  test('moves the rounded layer above the content so only the bottom corners round', () => {
    expect(paneBoundsOf({ rect: RECT, radius: 14 })).toEqual({
      cover: RECT,
      clip: { x: 0, y: -14, width: 704, height: 846 },
      content: { x: 0, y: 14, width: 704, height: 832 },
      radius: 14,
    })
  })

  test('squares a pane whose command carries no radius', () => {
    expect(paneBoundsOf({ rect: RECT, radius: undefined }).radius).toBe(0)
  })
})

const fakePane = () => {
  const seen = {
    cover: undefined,
    clip: undefined,
    blur: undefined,
    radius: undefined,
    content: undefined,
  }
  return {
    seen,
    pane: {
      cover: {
        setBounds: (rect) => {
          seen.cover = rect
        },
        setVisible: () => undefined,
      },
      clip: {
        setBounds: (rect) => {
          seen.clip = rect
        },
        setBackgroundBlur: (blur) => {
          seen.blur = blur
        },
        setBorderRadius: (radius) => {
          seen.radius = radius
        },
      },
      view: {
        setBounds: (rect) => {
          seen.content = rect
        },
      },
    },
  }
}

describe('placePane', () => {
  test('rounds the layer, offsets the page, and keeps the cover on the slot', () => {
    const { pane, seen } = fakePane()
    placePane({ pane, rect: RECT, radius: 14 })
    expect(seen).toEqual({
      cover: RECT,
      clip: { x: 0, y: -14, width: 704, height: 846 },
      blur: 0,
      radius: 14,
      content: { x: 0, y: 14, width: 704, height: 832 },
    })
  })
})

describe('showPane', () => {
  test('shows and hides the whole stack through the square cover', () => {
    const visible = []
    const pane = {
      cover: { setVisible: (next) => visible.push(next) },
      clip: {},
      view: {},
    }
    showPane({ pane, visible: true })
    showPane({ pane, visible: false })
    expect(visible).toEqual([true, false])
  })
})
