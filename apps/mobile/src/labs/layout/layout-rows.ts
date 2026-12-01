import type { TInsets } from '../../layout/posture'
import { barItemNameOf, rectLabelOf } from './layout-geometry'
import type { TJsLayout, TLayoutReport, TRect, TReservedRegion } from './layout-report'

export type TLabRow = { label: string; value: string }
export type TLabSection = { title: string; rows: TLabRow[] }

const NONE = 'none'

const insetsLabelOf = (insets: TInsets): string =>
  `t${insets.top} l${insets.left} b${insets.bottom} r${insets.right}`

const flagOf = (value: boolean): string => (value ? 'yes' : 'no')

const regionLabelOf = (region: TReservedRegion): string =>
  [
    `${region.isActive ? 'active' : 'inactive'} ${rectLabelOf(region.frame)}`,
    `local ${rectLabelOf(region.localFrame)}`,
    `margins ${insetsLabelOf(region.margins)}`,
    `id ${region.id}`,
  ].join('\n')

const regionRowsOf = ({
  prefix,
  regions,
}: {
  prefix: string
  regions: TReservedRegion[] | undefined
}): TLabRow[] => {
  if (regions === undefined || regions.length === 0) return [{ label: prefix, value: NONE }]
  return regions.map((region, index) => ({
    label: `${prefix} ${region.kind} ${index + 1}`,
    value: regionLabelOf(region),
  }))
}

const rectRowOf = ({ label, rect }: { label: string; rect: TRect | undefined }): TLabRow => ({
  label,
  value: rect === undefined ? NONE : rectLabelOf(rect),
})

const apiSectionOf = (report: TLayoutReport): TLabSection => {
  const { api } = report
  return {
    title: 'API availability',
    rows: [
      {
        label: 'reservedRegions compiled in (SDK guard)',
        value: flagOf(api.reservedRegionsCompiled),
      },
      { label: '#available(iOS 27.1)', value: flagOf(api.reservedRegionsAvailable) },
      {
        label: 'UIViewReservedRegion class at runtime',
        value: flagOf(api.reservedRegionClassPresent),
      },
      {
        label: 'view responds to reservedRegionsOfKind',
        value: flagOf(api.viewRespondsToReservedRegions),
      },
      { label: 'iOS', value: api.systemVersion },
      { label: 'model', value: api.simulatorModel ?? api.model },
      { label: 'built with SDK', value: api.DTSDKName ?? NONE },
      { label: 'SDK build', value: api.DTSDKBuild ?? NONE },
      { label: 'Xcode / build', value: `${api.DTXcode ?? NONE} / ${api.DTXcodeBuild ?? NONE}` },
      { label: 'platform version', value: api.DTPlatformVersion ?? NONE },
    ],
  }
}

const screenSectionOf = (report: TLayoutReport): TLabSection => {
  const { scene, window } = report
  return {
    title: 'Screen, window and scene',
    rows: [
      rectRowOf({ label: 'screen bounds', rect: report.screen.bounds }),
      rectRowOf({ label: 'screen native bounds', rect: report.screen.nativeBounds }),
      { label: 'screen scale', value: String(report.screen.scale) },
      rectRowOf({ label: 'window frame', rect: window?.frame }),
      {
        label: 'window safe area',
        value: window === undefined ? NONE : insetsLabelOf(window.safeAreaInsets),
      },
      {
        label: 'window layout margins',
        value: window === undefined ? NONE : insetsLabelOf(window.layoutMargins),
      },
      { label: 'scene orientation', value: scene?.interfaceOrientation ?? NONE },
      { label: 'scene effective orientation', value: scene?.effectiveOrientation ?? NONE },
      rectRowOf({ label: 'scene coordinate space', rect: scene?.coordinateSpaceBounds }),
      rectRowOf({
        label: 'effective geometry coordinate space',
        rect: scene?.effectiveCoordinateSpaceBounds,
      }),
      { label: 'traits verticalBarEdge', value: scene?.verticalBarEdge ?? NONE },
      {
        label: 'size class h / v',
        value:
          scene === undefined ? NONE : `${scene.horizontalSizeClass} / ${scene.verticalSizeClass}`,
      },
      {
        label: 'status bar frame',
        value: report.statusBar === undefined ? NONE : rectLabelOf(report.statusBar.frame),
      },
      {
        label: 'status bar hidden',
        value: report.statusBar === undefined ? NONE : flagOf(report.statusBar.isHidden),
      },
    ],
  }
}

const barSectionOf = (report: TLayoutReport): TLabSection => {
  const bar = report.navigationBar
  if (bar === undefined)
    return { title: 'Navigation bar', rows: [{ label: 'navigation bar', value: NONE }] }
  const { directionalLayoutMargins: directional } = bar
  return {
    title: 'Navigation bar',
    rows: [
      rectRowOf({ label: 'frame in window', rect: bar.frame }),
      rectRowOf({ label: 'bounds', rect: bar.bounds }),
      { label: 'layout margins', value: insetsLabelOf(bar.layoutMargins) },
      {
        label: 'directional layout margins',
        value: `t${directional.top} lead${directional.leading} b${directional.bottom} trail${directional.trailing}`,
      },
      { label: 'safe area', value: insetsLabelOf(bar.safeAreaInsets) },
      {
        label: 'hidden / translucent',
        value: `${flagOf(bar.isHidden)} / ${flagOf(bar.isTranslucent)}`,
      },
      ...bar.privateViewDerivedItems.map((item) => ({
        label: `private bar item ${barItemNameOf(item)}`,
        value: `${item.type} ${rectLabelOf(item.frame)}`,
      })),
      ...bar.privateViewDerivedSubviews.map((subview, index) => ({
        label: `private subview ${index + 1} depth ${subview.depth}`,
        value: `${subview.type} ${rectLabelOf(subview.frame)} ${subview.accessibilityLabel}`.trim(),
      })),
    ],
  }
}

const tabBarSectionOf = (report: TLayoutReport): TLabSection => {
  const { tabBar } = report
  return {
    title: 'Tab bar',
    rows: [
      rectRowOf({ label: 'frame', rect: tabBar?.frame }),
      {
        label: 'hidden / attached to window',
        value:
          tabBar === undefined
            ? NONE
            : `${flagOf(tabBar.isHidden)} / ${flagOf(tabBar.attachedToWindow)}`,
      },
    ],
  }
}

const jsSectionOf = (js: TJsLayout): TLabSection => ({
  title: 'JS values',
  rows: [
    { label: 'safe-area-context insets', value: insetsLabelOf(js.safeAreaInsets) },
    { label: 'useWindowDimensions', value: `${js.windowWidth}x${js.windowHeight}` },
    { label: 'sideColumnInsetOf', value: String(js.sideColumnInset) },
    { label: 'useContentWidth', value: String(js.contentWidth) },
    { label: 'usePosture sessionsList', value: js.sessionsList },
    { label: 'leadingTitleWidthOf (1 button)', value: String(js.pillWidth) },
    { label: 'useVerticalBarEdgeIOS (expo-status-bar)', value: String(js.verticalBarEdge) },
    { label: 'useHinge (expo-hinge)', value: js.hinge },
  ],
})

export const jsRowsOf = (js: TJsLayout): TLabSection[] => [jsSectionOf(js)]

export const sectionsOf = ({
  report,
  js,
}: {
  report: TLayoutReport | undefined
  js: TJsLayout
}): TLabSection[] => {
  if (report === undefined) return jsRowsOf(js)
  return [
    apiSectionOf(report),
    screenSectionOf(report),
    {
      title: 'Reserved regions',
      rows: [
        ...regionRowsOf({ prefix: 'window', regions: report.regions?.window }),
        ...regionRowsOf({ prefix: 'probe', regions: report.regions?.probe }),
      ],
    },
    barSectionOf(report),
    tabBarSectionOf(report),
    {
      title: 'Probe view',
      rows: [
        rectRowOf({ label: 'frame in window', rect: report.probe.frame }),
        { label: 'safe area', value: insetsLabelOf(report.probe.safeAreaInsets) },
      ],
    },
    jsSectionOf(js),
  ]
}
