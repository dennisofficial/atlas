import { describe, expect, test } from 'bun:test'

import { paneBoundsOf, placePane, showPane, warmPane } from '../pane-view.js'

const RECT = { x: 512, y: 64, width: 704, height: 832 }

describe('paneBoundsOf', () => {
  test('keeps a square pane on the slot with its rounded layer corners outside the cover', () => {
    expect(paneBoundsOf({ rect: RECT, radius: 0 })).toEqual({
      cover: RECT,
      clip: { x: -1, y: -1, width: 706, height: 834 },
      content: { x: 1, y: 1, width: 704, height: 832 },
      radius: 1,
    })
  })

  test('rounds a subpixel radius to the whole pixels Electron accepts', () => {
    expect(paneBoundsOf({ rect: RECT, radius: 13.6 }).radius).toBe(14)
    expect(paneBoundsOf({ rect: RECT, radius: 0.4 }).radius).toBe(1)
    expect(paneBoundsOf({ rect: RECT, radius: 0.4 }).content).toEqual({
      x: 1,
      y: 1,
      width: 704,
      height: 832,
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
    expect(paneBoundsOf({ rect: RECT, radius: undefined })).toEqual(
      paneBoundsOf({ rect: RECT, radius: 0 }),
    )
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

const OTHER_RECT = { x: 0, y: 0, width: 320, height: 200 }

const warmablePane = () => {
  let release = () => undefined
  const seen = { cover: [], content: [], visible: [] }
  const pane = {
    cover: {
      setBounds: (rect) => seen.cover.push(rect),
      setVisible: (visible) => seen.visible.push(visible),
    },
    clip: {
      setBounds: () => undefined,
      setBackgroundBlur: () => undefined,
      setBorderRadius: () => undefined,
    },
    view: {
      setBounds: (rect) => seen.content.push(rect),
      webContents: {
        executeJavaScript: () =>
          new Promise((resolve) => {
            release = () => resolve(1)
          }),
      },
    },
  }
  return { pane, seen, release: () => release() }
}

describe('warmPane', () => {
  test('restores the last rect once the warm frame has painted', async () => {
    const { pane, seen, release } = warmablePane()
    const warmed = warmPane({ pane, rect: RECT })

    release()
    await warmed

    expect(seen.cover).toEqual([{ x: 0, y: 0, width: 1, height: 1 }, RECT])
    expect(seen.visible).toEqual([true])
  })

  test('keeps a placement made while the warm frame was pending', async () => {
    const { pane, seen, release } = warmablePane()
    const warmed = warmPane({ pane, rect: RECT })

    placePane({ pane, rect: OTHER_RECT, radius: 0 })
    release()
    await warmed

    expect(seen.cover.at(-1)).toEqual(OTHER_RECT)
    expect(seen.content.at(-1)).toEqual({ ...OTHER_RECT, x: 1, y: 1 })
  })
})
