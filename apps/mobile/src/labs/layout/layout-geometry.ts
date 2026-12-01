import type { TBarItem, TJsLayout, TLayoutReport, TRect, TReservedRegion } from './layout-report'

export const LAB_ITEM_LABEL_PREFIX = 'Lab item'

export enum EOverlayStyle {
  Fill = 'fill',
  Outline = 'outline',
  Dashed = 'dashed',
}

export enum EOverlayKind {
  StatusBar = 'statusBar',
  OcclusionActive = 'occlusionActive',
  OcclusionInactive = 'occlusionInactive',
  Division = 'division',
  NavigationBar = 'navigationBar',
  NavigationBarMargins = 'navigationBarMargins',
  WindowSafeArea = 'windowSafeArea',
  SideColumn = 'sideColumn',
  Pill = 'pill',
  BarItem = 'barItem',
  TabBar = 'tabBar',
}

export type TOverlayLayer = {
  key: string
  kind: EOverlayKind
  label: string
  rect: TRect
  color: string
  style: EOverlayStyle
}

type TLegendEntry = { kind: EOverlayKind; name: string; color: string; style: EOverlayStyle }

export const LEGEND: TLegendEntry[] = [
  {
    kind: EOverlayKind.StatusBar,
    name: 'Status bar frame',
    color: '#ff3b30',
    style: EOverlayStyle.Fill,
  },
  {
    kind: EOverlayKind.OcclusionActive,
    name: 'Occlusion region, active',
    color: '#ff9500',
    style: EOverlayStyle.Fill,
  },
  {
    kind: EOverlayKind.OcclusionInactive,
    name: 'Occlusion region, inactive',
    color: '#ff9500',
    style: EOverlayStyle.Dashed,
  },
  {
    kind: EOverlayKind.Division,
    name: 'Division region',
    color: '#0a84ff',
    style: EOverlayStyle.Fill,
  },
  {
    kind: EOverlayKind.NavigationBar,
    name: 'Navigation bar frame',
    color: '#30d158',
    style: EOverlayStyle.Outline,
  },
  {
    kind: EOverlayKind.NavigationBarMargins,
    name: 'Navigation bar inside its layout margins',
    color: '#30d158',
    style: EOverlayStyle.Fill,
  },
  {
    kind: EOverlayKind.WindowSafeArea,
    name: 'Window safe area',
    color: '#ffd60a',
    style: EOverlayStyle.Outline,
  },
  {
    kind: EOverlayKind.SideColumn,
    name: 'JS side column (sideColumnInsetOf)',
    color: '#bf5af2',
    style: EOverlayStyle.Fill,
  },
  {
    kind: EOverlayKind.Pill,
    name: 'JS pill width (leadingTitleWidthOf)',
    color: '#32d4f5',
    style: EOverlayStyle.Outline,
  },
  {
    kind: EOverlayKind.BarItem,
    name: 'Bar items 1 to 4 and back',
    color: '#ffffff',
    style: EOverlayStyle.Outline,
  },
  { kind: EOverlayKind.TabBar, name: 'Tab bar', color: '#ff2d92', style: EOverlayStyle.Outline },
]

const legendOf = (kind: EOverlayKind): TLegendEntry => {
  const entry = LEGEND.find((candidate) => candidate.kind === kind)
  if (entry === undefined) throw new Error(`no legend entry for ${kind}`)
  return entry
}

export const rectLabelOf = (rect: TRect): string =>
  `${Math.round(rect.x)},${Math.round(rect.y)} ${Math.round(rect.width)}x${Math.round(rect.height)}`

export const localRectOf = ({ rect, origin }: { rect: TRect; origin: TRect }): TRect => ({
  x: rect.x - origin.x,
  y: rect.y - origin.y,
  width: rect.width,
  height: rect.height,
})

const layerOf = ({
  kind,
  key,
  name,
  rect,
}: {
  kind: EOverlayKind
  key: string
  name: string
  rect: TRect
}): TOverlayLayer => {
  const entry = legendOf(kind)
  return {
    key,
    kind,
    label: `${name} ${rectLabelOf(rect)}`,
    rect,
    color: entry.color,
    style: entry.style,
  }
}

export const barItemNameOf = (item: TBarItem): string => {
  if (item.label.startsWith(LAB_ITEM_LABEL_PREFIX))
    return item.label.slice(LAB_ITEM_LABEL_PREFIX.length).trim()
  return item.label.toLowerCase().includes('back') ? 'back' : item.label
}

const regionKindOf = (region: TReservedRegion): EOverlayKind => {
  if (region.kind === 'division') return EOverlayKind.Division
  return region.isActive ? EOverlayKind.OcclusionActive : EOverlayKind.OcclusionInactive
}

export const distinctRegionsOf = (report: TLayoutReport): TReservedRegion[] => {
  const seen = new Set<string>()
  const distinct: TReservedRegion[] = []
  const all = [...(report.regions?.window ?? []), ...(report.regions?.probe ?? [])]
  for (const region of all) {
    const key = `${region.kind}:${region.id}:${rectLabelOf(region.frame)}`
    if (seen.has(key)) continue
    seen.add(key)
    distinct.push(region)
  }
  return distinct
}

const regionLayersOf = (report: TLayoutReport): TOverlayLayer[] =>
  distinctRegionsOf(report).map((region, index) =>
    layerOf({
      kind: regionKindOf(region),
      key: `region-${index}`,
      name: `${region.kind}${region.isActive ? '' : ' off'}`,
      rect: region.frame,
    }),
  )

const nativeLayersOf = (report: TLayoutReport): TOverlayLayer[] => {
  const layers: TOverlayLayer[] = []
  const { statusBar, window, navigationBar } = report
  if (statusBar !== undefined && !statusBar.isHidden) {
    layers.push(
      layerOf({
        kind: EOverlayKind.StatusBar,
        key: 'status-bar',
        name: 'status',
        rect: statusBar.frame,
      }),
    )
  }
  if (window !== undefined) {
    const { frame, safeAreaInsets } = window
    layers.push(
      layerOf({
        kind: EOverlayKind.WindowSafeArea,
        key: 'safe-area',
        name: 'safe',
        rect: {
          x: frame.x + safeAreaInsets.left,
          y: frame.y + safeAreaInsets.top,
          width: frame.width - safeAreaInsets.left - safeAreaInsets.right,
          height: frame.height - safeAreaInsets.top - safeAreaInsets.bottom,
        },
      }),
    )
  }
  if (navigationBar !== undefined) {
    const { frame, layoutMargins } = navigationBar
    layers.push(
      layerOf({ kind: EOverlayKind.NavigationBar, key: 'bar', name: 'bar', rect: frame }),
      layerOf({
        kind: EOverlayKind.NavigationBarMargins,
        key: 'bar-margins',
        name: 'bar margins',
        rect: {
          x: frame.x + layoutMargins.left,
          y: frame.y + layoutMargins.top,
          width: frame.width - layoutMargins.left - layoutMargins.right,
          height: frame.height - layoutMargins.top - layoutMargins.bottom,
        },
      }),
    )
  }
  if (report.tabBar?.attachedToWindow === true) {
    layers.push(
      layerOf({
        kind: EOverlayKind.TabBar,
        key: 'tab-bar',
        name: 'tabs',
        rect: report.tabBar.frame,
      }),
    )
  }
  for (const [index, item] of (navigationBar?.privateViewDerivedItems ?? []).entries()) {
    layers.push(
      layerOf({
        kind: EOverlayKind.BarItem,
        key: `bar-item-${index}`,
        name: `item ${barItemNameOf(item)}`,
        rect: item.frame,
      }),
    )
  }
  return layers
}

const jsLayersOf = ({ report, js }: { report: TLayoutReport; js: TJsLayout }): TOverlayLayer[] => {
  const layers: TOverlayLayer[] = []
  if (js.sideColumnInset > 0) {
    layers.push(
      layerOf({
        kind: EOverlayKind.SideColumn,
        key: 'side-column',
        name: 'side',
        rect: {
          x: js.windowWidth - js.sideColumnInset,
          y: 0,
          width: js.sideColumnInset,
          height: js.windowHeight,
        },
      }),
    )
  }
  const bar = report.navigationBar
  if (bar !== undefined) {
    layers.push(
      layerOf({
        kind: EOverlayKind.Pill,
        key: 'pill',
        name: 'pill',
        rect: {
          x: bar.frame.x + bar.layoutMargins.left,
          y: bar.frame.y,
          width: js.pillWidth,
          height: bar.frame.height,
        },
      }),
    )
  }
  return layers
}

export const overlayLayersOf = ({
  report,
  js,
}: {
  report: TLayoutReport
  js: TJsLayout
}): TOverlayLayer[] => [
  ...nativeLayersOf(report),
  ...regionLayersOf(report),
  ...jsLayersOf({ report, js }),
]
