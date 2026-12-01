import type { TInsets } from '../../layout/posture'

export type TRect = { x: number; y: number; width: number; height: number }

export type TDirectionalInsets = { top: number; leading: number; bottom: number; trailing: number }

export type TReservedRegion = {
  kind: 'occlusion' | 'division'
  isActive: boolean
  id: string
  frame: TRect
  localFrame: TRect
  margins: TInsets
}

export type TBarSubview = { depth: number; type: string; frame: TRect; accessibilityLabel: string }

export type TBarItem = { label: string; type: string; frame: TRect }

export type TTabBarReport = { frame: TRect; isHidden: boolean; attachedToWindow: boolean }

export type TApiReport = {
  reservedRegionsCompiled: boolean
  reservedRegionsAvailable: boolean
  reservedRegionClassPresent: boolean
  viewRespondsToReservedRegions: boolean
  systemVersion: string
  model: string
  simulatorModel?: string
  DTSDKName?: string
  DTSDKBuild?: string
  DTXcode?: string
  DTXcodeBuild?: string
  DTPlatformVersion?: string
}

export type TSceneReport = {
  interfaceOrientation: string
  effectiveOrientation: string
  coordinateSpaceBounds: TRect
  effectiveCoordinateSpaceBounds?: TRect
  verticalBarEdge: string
  horizontalSizeClass: string
  verticalSizeClass: string
}

export type TNavigationBarReport = {
  frame: TRect
  bounds: TRect
  layoutMargins: TInsets
  directionalLayoutMargins: TDirectionalInsets
  safeAreaInsets: TInsets
  isHidden: boolean
  isTranslucent: boolean
  privateViewDerivedItems: TBarItem[]
  privateViewDerivedSubviews: TBarSubview[]
}

export type TLayoutReport = {
  api: TApiReport
  screen: { bounds: TRect; nativeBounds: TRect; scale: number }
  probe: { frame: TRect; safeAreaInsets: TInsets }
  window?: { frame: TRect; safeAreaInsets: TInsets; layoutMargins: TInsets }
  regions?: { window: TReservedRegion[]; probe: TReservedRegion[] }
  scene?: TSceneReport
  statusBar?: { frame: TRect; isHidden: boolean }
  navigationBar?: TNavigationBarReport
  tabBar?: TTabBarReport
}

export type TJsLayout = {
  windowWidth: number
  windowHeight: number
  safeAreaInsets: TInsets
  contentWidth: number
  sideColumnInset: number
  sessionsList: string
  pillWidth: number
  verticalBarEdge: string | null
  hinge: string
}
