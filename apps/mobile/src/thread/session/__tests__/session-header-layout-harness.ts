import { expect, mock } from 'bun:test'
import type { NativeStackNavigationOptions } from 'expo-router'
import { isValidElement, type ReactNode } from 'react'

import type { SessionHeader } from '../session-header'
import { EWorkKind } from '../../../sessions/session-groups'

const noopComponent = () => null

export const AccountButton = (_props: Record<string, never>) => null
export const NewSessionButton = (_props: Record<string, never>) => null
export const SessionsButton = (_props: { onPress: () => void }) => null
export const SessionTitle = (_props: { header: SessionHeader }) => null
export const SessionTitleGlass = (_props: {
  header: SessionHeader
  lead?: ReactNode
  stretched?: boolean
}) => null
export const FittedLeadingTitle = (_props: {
  lead?: ReactNode
  title: ReactNode
  glassTitle: boolean
  buttons: number
  barWidth: number
}) => null

mock.module('react-native', () => ({
  Platform: {
    OS: 'ios',
    select: (options: Record<string, unknown>) => options.ios ?? options.default,
  },
  codegenNativeComponent: noopComponent,
  processColor: (colour: string) => colour,
  requireNativeComponent: noopComponent,
  NativeModules: {},
  UIManager: {},
  View: noopComponent,
  Text: noopComponent,
  Pressable: noopComponent,
  StyleSheet: { create: <T>(styles: T): T => styles, flatten: <T>(style: T): T => style },
  Dimensions: { get: () => ({ width: 402, height: 874, scale: 3, fontScale: 1 }) },
  PixelRatio: { get: () => 3, getFontScale: () => 1 },
  useColorScheme: () => 'light',
  useWindowDimensions: () => ({ width: 402, height: 874, scale: 3, fontScale: 1 }),
  Appearance: { getColorScheme: () => 'light' },
  Animated: {
    View: noopComponent,
    Text: noopComponent,
    ScrollView: noopComponent,
    Value: class Value {},
    timing: () => ({ start: () => undefined }),
    spring: () => ({ start: () => undefined }),
    event: () => () => undefined,
    createAnimatedComponent: (component: unknown) => component,
  },
  Easing: {},
  InteractionManager: { runAfterInteractions: (task: () => void) => task() },
  Keyboard: { dismiss: () => undefined },
  Alert: { alert: () => undefined },
  Linking: { openURL: () => Promise.resolve() },
  Share: { share: () => Promise.resolve() },
  FlatList: noopComponent,
  ScrollView: noopComponent,
  SectionList: noopComponent,
  VirtualizedList: noopComponent,
  Image: noopComponent,
  Modal: noopComponent,
  TextInput: noopComponent,
  TouchableOpacity: noopComponent,
  TouchableHighlight: noopComponent,
  TouchableWithoutFeedback: noopComponent,
  ActivityIndicator: noopComponent,
  RefreshControl: noopComponent,
  Switch: noopComponent,
  KeyboardAvoidingView: noopComponent,
  SafeAreaView: noopComponent,
  findNodeHandle: () => null,
  NativeEventEmitter: class NativeEventEmitter {
    addListener = () => ({ remove: () => undefined })
  },
  DeviceEventEmitter: { addListener: () => ({ remove: () => undefined }) },
  I18nManager: { isRTL: false },
  BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
  LayoutAnimation: { configureNext: () => undefined },
  AccessibilityInfo: { isReduceMotionEnabled: () => Promise.resolve(false) },
}))
mock.module('expo-router', () => ({
  router: { push: () => undefined, back: () => undefined },
  useRouter: () => ({ push: () => undefined, back: () => undefined }),
  useNavigation: () => ({ setOptions: () => undefined }),
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({}),
  Link: noopComponent,
}))
mock.module('react-native-svg', () => ({
  default: noopComponent,
  Svg: noopComponent,
  Circle: noopComponent,
  Ellipse: noopComponent,
  G: noopComponent,
  Line: noopComponent,
  Path: noopComponent,
  Polygon: noopComponent,
  Polyline: noopComponent,
  Rect: noopComponent,
  Defs: noopComponent,
  ClipPath: noopComponent,
  Mask: noopComponent,
  Stop: noopComponent,
  LinearGradient: noopComponent,
  RadialGradient: noopComponent,
  Use: noopComponent,
}))
mock.module('../../../navigation/account-button', () => ({ AccountButton }))
mock.module('../../../navigation/new-session-button', () => ({ NewSessionButton }))
mock.module('../../../navigation/sessions-button', () => ({ SessionsButton }))
mock.module('../../../navigation/fitted-leading-title', () => ({ FittedLeadingTitle }))
mock.module('../../components/session-title', () => ({ SessionTitle }))
mock.module('../../components/session-title-glass', () => ({ SessionTitleGlass }))

export const BAR_WIDTH = 470

export const header: SessionHeader = {
  title: 'One-off: verify agent host latency fixes in production',
  work: { kind: EWorkKind.Branch, branch: null },
}

export const titleRendererOf = (options: NativeStackNavigationOptions): (() => ReactNode) => {
  const { headerTitle } = options
  if (typeof headerTitle !== 'function') throw new Error('expected a header title renderer')
  return () => headerTitle({ children: '' })
}

export const glassPropsOf = (options: NativeStackNavigationOptions) => {
  const element = titleRendererOf(options)()
  if (!isValidElement<{ lead?: ReactNode; stretched?: boolean; trailingInset?: number }>(element))
    throw new Error('expected a glass title element')
  expect(element.type).toBe(SessionTitleGlass)
  return element.props
}

export const leftItemsOf = (options: NativeStackNavigationOptions) =>
  options.unstable_headerLeftItems?.({})

export const firstLeftItemOf = (options: NativeStackNavigationOptions) => {
  const items = leftItemsOf(options)
  if (items === undefined || items.length === 0) throw new Error('expected a leading item')
  return items[0]
}

export const fittedTitleOf = (options: NativeStackNavigationOptions) => {
  const item = firstLeftItemOf(options)
  if (item?.type !== 'custom') throw new Error('expected a custom leading item')
  if (
    !isValidElement<{
      lead?: ReactNode
      glassTitle: boolean
      buttons: number
      barWidth: number
      safeStart?: boolean
      fill?: boolean
    }>(item.element)
  )
    throw new Error('expected a fitted leading title element')
  expect(item.element.type).toBe(FittedLeadingTitle)
  return item.element.props
}

export const detailsItemOf = (options: NativeStackNavigationOptions) =>
  options.unstable_headerRightItems?.({})[0]

export const expectDetailsFollowOpen = (options: NativeStackNavigationOptions, open: boolean) => {
  expect(detailsItemOf(options)).toMatchObject({
    type: 'button',
    icon: { type: 'sfSymbol', name: open ? 'info.circle.fill' : 'info.circle' },
    selected: open,
  })
}
