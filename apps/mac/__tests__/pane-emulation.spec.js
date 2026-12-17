import { describe, expect, test } from 'bun:test'

import { emulatePane, emulationOf, pageScaleOf, validViewport } from '../pane-emulation.js'
import { placeShownPane } from '../pane-view.js'

const RECT = { x: 40, y: 80, width: 720, height: 450 }
const LAPTOP = { width: 1440, height: 900 }

const fakeContents = ({ zoom = 1 } = {}) => {
  const calls = []
  const handlers = new Map()
  const contents = {
    calls,
    destroyed: false,
    on: (name, handler) => handlers.set(name, [...(handlers.get(name) ?? []), handler]),
    emit: (name, ...args) => {
      for (const handler of handlers.get(name) ?? []) handler({}, ...args)
    },
    listeners: (name) => (handlers.get(name) ?? []).length,
    isDestroyed: () => contents.destroyed,
    getZoomFactor: () => zoom,
    enableDeviceEmulation: (params) => calls.push({ kind: 'enable', params }),
    disableDeviceEmulation: () => calls.push({ kind: 'disable' }),
  }
  return contents
}

describe('emulationOf', () => {
  test('lays the page out at the viewport and scales it into the rect', () => {
    expect(emulationOf({ rect: RECT, viewport: LAPTOP })).toEqual({
      screenPosition: 'desktop',
      screenSize: LAPTOP,
      viewPosition: { x: 0, y: 0 },
      deviceScaleFactor: 0,
      viewSize: LAPTOP,
      scale: 0.5,
    })
  })

  test('rounds a subpixel viewport to whole pixels', () => {
    expect(
      emulationOf({ rect: RECT, viewport: { width: 1439.6, height: 900.2 } })?.viewSize,
    ).toEqual(LAPTOP)
  })

  test('emulates nothing without a viewport', () => {
    expect(emulationOf({ rect: RECT, viewport: undefined })).toBeUndefined()
  })
})

describe('emulatePane', () => {
  test('enables emulation once for a repeated placement', () => {
    const contents = fakeContents()
    emulatePane({ webContents: contents, rect: RECT, viewport: LAPTOP })
    emulatePane({ webContents: contents, rect: { ...RECT }, viewport: { ...LAPTOP } })
    expect(contents.calls).toHaveLength(1)
    expect(contents.calls[0]?.params.scale).toBe(0.5)
  })

  test('rescales when the rect changes', () => {
    const contents = fakeContents()
    emulatePane({ webContents: contents, rect: RECT, viewport: LAPTOP })
    emulatePane({ webContents: contents, rect: { ...RECT, width: 360 }, viewport: LAPTOP })
    expect(contents.calls.map((call) => call.params?.scale)).toEqual([0.5, 0.25])
  })

  test('turns emulation off when the viewport goes, and never touches an unemulated page', () => {
    const contents = fakeContents()
    emulatePane({ webContents: contents, rect: RECT, viewport: undefined })
    expect(contents.calls).toEqual([])
    emulatePane({ webContents: contents, rect: RECT, viewport: LAPTOP })
    emulatePane({ webContents: contents, rect: RECT, viewport: undefined })
    expect(contents.calls.map((call) => call.kind)).toEqual(['enable', 'disable'])
  })

  test('applies the emulation again when the main frame commits a new document', () => {
    const contents = fakeContents()
    emulatePane({ webContents: contents, rect: RECT, viewport: LAPTOP })
    emulatePane({ webContents: contents, rect: { ...RECT, width: 360 }, viewport: LAPTOP })
    contents.emit('did-frame-navigate', 'https://example.com/', 200, 'OK', true)
    contents.emit('did-frame-navigate', 'https://example.com/frame', 200, 'OK', false)
    expect(contents.calls.map((call) => call.params?.scale)).toEqual([0.5, 0.25, 0.25])
    expect(contents.listeners('did-frame-navigate')).toBe(1)
  })

  test('stops applying it on navigation once the viewport is gone', () => {
    const contents = fakeContents()
    emulatePane({ webContents: contents, rect: RECT, viewport: LAPTOP })
    emulatePane({ webContents: contents, rect: RECT, viewport: undefined })
    contents.emit('did-frame-navigate', 'https://example.com/', 200, 'OK', true)
    expect(contents.calls.map((call) => call.kind)).toEqual(['enable', 'disable'])
  })
})

describe('pageScaleOf', () => {
  test('maps page pixels to view pixels through zoom and emulation', () => {
    const contents = fakeContents({ zoom: 1.2 })
    expect(pageScaleOf(contents)).toBe(1.2)
    emulatePane({ webContents: contents, rect: RECT, viewport: LAPTOP })
    expect(pageScaleOf(contents)).toBeCloseTo(0.6)
  })

  test('falls back to 1 for a page without a usable zoom', () => {
    expect(pageScaleOf({})).toBe(1)
    expect(pageScaleOf(fakeContents({ zoom: Number.NaN }))).toBe(1)
  })
})

describe('validViewport', () => {
  test('accepts a missing or positive viewport and refuses anything else', () => {
    expect(validViewport(undefined)).toBe(true)
    expect(validViewport(LAPTOP)).toBe(true)
    expect(validViewport({ width: 0, height: 900 })).toBe(false)
    expect(validViewport({ width: '1440', height: 900 })).toBe(false)
    expect(validViewport(null)).toBe(false)
  })
})

describe('placeShownPane', () => {
  test('places the pane and emulates the viewport the command carries', () => {
    const contents = fakeContents()
    const seen = []
    const view = () => ({
      setBounds: (rect) => seen.push(rect),
      setVisible: () => undefined,
      setBackgroundBlur: () => undefined,
      setBorderRadius: () => undefined,
    })
    const pane = { cover: view(), clip: view(), view: { ...view(), webContents: contents } }
    placeShownPane({ pane, command: { kind: 'setRect', rect: RECT, viewport: LAPTOP } })
    expect(seen[0]).toEqual(RECT)
    expect(contents.calls[0]?.params.viewSize).toEqual(LAPTOP)
  })

  test('leaves a destroyed page alone', () => {
    const contents = fakeContents()
    contents.destroyed = true
    const view = () => ({
      setBounds: () => undefined,
      setBackgroundBlur: () => undefined,
      setBorderRadius: () => undefined,
    })
    const pane = { cover: view(), clip: view(), view: { ...view(), webContents: contents } }
    placeShownPane({ pane, command: { kind: 'setRect', rect: RECT, viewport: LAPTOP } })
    expect(contents.calls).toEqual([])
  })
})
