import { describe, expect, it } from 'bun:test'

import {
  barItemNameOf,
  distinctRegionsOf,
  EOverlayKind,
  localRectOf,
  overlayLayersOf,
  rectLabelOf,
} from '../layout-geometry'
import type { TJsLayout, TLayoutReport, TReservedRegion } from '../layout-report'
import { sectionsOf } from '../layout-rows'

const NO_INSETS = { top: 0, left: 0, bottom: 0, right: 0 }

const region = (overrides: Partial<TReservedRegion>): TReservedRegion => ({
  kind: 'occlusion',
  isActive: true,
  id: 'r1',
  frame: { x: 300, y: 0, width: 80, height: 54 },
  localFrame: { x: 300, y: 0, width: 80, height: 54 },
  margins: NO_INSETS,
  ...overrides,
})

const reportOf = (overrides: Partial<TLayoutReport> = {}): TLayoutReport => ({
  api: {
    reservedRegionsCompiled: true,
    reservedRegionsAvailable: true,
    reservedRegionClassPresent: true,
    viewRespondsToReservedRegions: true,
    systemVersion: '27.1',
    model: 'iPhone18,9',
  },
  screen: {
    bounds: { x: 0, y: 0, width: 393, height: 852 },
    nativeBounds: { x: 0, y: 0, width: 1179, height: 2556 },
    scale: 3,
  },
  probe: { frame: { x: 0, y: 0, width: 393, height: 852 }, safeAreaInsets: NO_INSETS },
  ...overrides,
})

const js: TJsLayout = {
  windowWidth: 393,
  windowHeight: 852,
  safeAreaInsets: { top: 54, left: 0, bottom: 34, right: 84 },
  contentWidth: 309,
  sideColumnInset: 84,
  sessionsList: 'stacked',
  pillWidth: 209,
  verticalBarEdge: 'trailing',
  hinge: 'null',
}

describe('localRectOf', () => {
  it('moves a window rect into the probe space and keeps its size', () => {
    expect(
      localRectOf({
        rect: { x: 100, y: 60, width: 20, height: 10 },
        origin: { x: 10, y: 50, width: 400, height: 800 },
      }),
    ).toEqual({ x: 90, y: 10, width: 20, height: 10 })
  })
})

describe('rectLabelOf', () => {
  it('rounds to whole points', () => {
    expect(rectLabelOf({ x: 0.4, y: 53.6, width: 392.5, height: 44.2 })).toBe('0,54 393x44')
  })
})

describe('distinctRegionsOf', () => {
  it('drops a region that the window and the probe both report', () => {
    const shared = region({})
    const report = reportOf({
      regions: { window: [shared, region({ kind: 'division', id: 'fold' })], probe: [shared] },
    })
    expect(distinctRegionsOf(report).map((entry) => entry.id)).toEqual(['r1', 'fold'])
  })
})

describe('overlayLayersOf', () => {
  it('draws only the js layers when the native report has no window', () => {
    const kinds = overlayLayersOf({ report: reportOf(), js }).map((layer) => layer.kind)
    expect(kinds).toEqual([EOverlayKind.SideColumn])
  })

  it('places the side column at the right edge of the window', () => {
    const [layer] = overlayLayersOf({ report: reportOf(), js })
    expect(layer?.rect).toEqual({ x: 309, y: 0, width: 84, height: 852 })
  })

  it('skips the side column when the js inset is zero', () => {
    const layers = overlayLayersOf({ report: reportOf(), js: { ...js, sideColumnInset: 0 } })
    expect(layers).toEqual([])
  })

  it('splits active and inactive occlusions and division regions by kind', () => {
    const report = reportOf({
      regions: {
        window: [
          region({ id: 'a' }),
          region({ id: 'b', isActive: false }),
          region({ id: 'c', kind: 'division' }),
        ],
        probe: [],
      },
    })
    const kinds = overlayLayersOf({ report, js: { ...js, sideColumnInset: 0 } }).map(
      (layer) => layer.kind,
    )
    expect(kinds).toEqual([
      EOverlayKind.OcclusionActive,
      EOverlayKind.OcclusionInactive,
      EOverlayKind.Division,
    ])
  })

  it('insets the navigation bar by its layout margins and starts the pill at the leading margin', () => {
    const report = reportOf({
      navigationBar: {
        frame: { x: 0, y: 54, width: 393, height: 44 },
        bounds: { x: 0, y: 0, width: 393, height: 44 },
        layoutMargins: { top: 0, left: 16, bottom: 0, right: 84 },
        directionalLayoutMargins: { top: 0, leading: 16, bottom: 0, trailing: 84 },
        safeAreaInsets: NO_INSETS,
        isHidden: false,
        isTranslucent: true,
        privateViewDerivedItems: [],
        privateViewDerivedSubviews: [],
      },
    })
    const layers = overlayLayersOf({ report, js })
    const byKind = (kind: EOverlayKind) => layers.find((layer) => layer.kind === kind)?.rect
    expect(byKind(EOverlayKind.NavigationBarMargins)).toEqual({
      x: 16,
      y: 54,
      width: 293,
      height: 44,
    })
    expect(byKind(EOverlayKind.Pill)).toEqual({ x: 16, y: 54, width: 209, height: 44 })
  })

  it('leaves out a hidden status bar', () => {
    const report = reportOf({
      statusBar: { frame: { x: 0, y: 0, width: 393, height: 54 }, isHidden: true },
    })
    const kinds = overlayLayersOf({ report, js: { ...js, sideColumnInset: 0 } }).map(
      (layer) => layer.kind,
    )
    expect(kinds).toEqual([])
  })
})

describe('bar items and tab bar', () => {
  const frame = { x: 10, y: 60, width: 40, height: 40 }

  it('names lab items by number and the back button as back', () => {
    expect(barItemNameOf({ label: 'Lab item 3', type: 'X', frame })).toBe('3')
    expect(barItemNameOf({ label: 'Back', type: 'X', frame })).toBe('back')
  })

  it('draws a tab bar only while it is attached to the window', () => {
    const tabBar = { frame, isHidden: false, attachedToWindow: true }
    const none = { ...js, sideColumnInset: 0 }
    const drawn = overlayLayersOf({ report: reportOf({ tabBar }), js: none })
    const detached = overlayLayersOf({
      report: reportOf({ tabBar: { ...tabBar, attachedToWindow: false } }),
      js: none,
    })
    expect(drawn.map((layer) => layer.kind)).toEqual([EOverlayKind.TabBar])
    expect(detached).toEqual([])
  })
})

describe('sectionsOf', () => {
  it('lists only the js values without a native report', () => {
    expect(sectionsOf({ report: undefined, js }).map((section) => section.title)).toEqual([
      'JS values',
    ])
  })

  it('states whether the reserved region code was compiled in', () => {
    const report = reportOf({
      api: { ...reportOf().api, reservedRegionsCompiled: false },
    })
    const api = sectionsOf({ report, js })[0]
    expect(api?.rows[0]).toEqual({
      label: 'reservedRegions compiled in (SDK guard)',
      value: 'no',
    })
  })
})
