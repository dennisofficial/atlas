import { describe, expect, it, mock } from 'bun:test'
import type { NativeStackNavigationOptions } from 'expo-router'
import { isValidElement, type ReactNode } from 'react'

import { ESessionHeaderLayout } from '../../../labs/header/session-header-layout'
import { EWorkKind } from '../../../sessions/session-groups'
import type { SessionHeader } from '../session-header'

const noopComponent = () => null

const AccountButton = (_props: Record<string, never>) => null
const NewSessionButton = (_props: Record<string, never>) => null
const SessionsButton = (_props: { onPress: () => void }) => null
const SessionTitle = (_props: { header: SessionHeader }) => null
const SessionTitleGlass = (_props: {
  header: SessionHeader
  lead?: ReactNode
  stretched?: boolean
}) => null
const FittedLeadingTitle = (_props: {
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

const { sessionHeaderOptionsOf } = await import('../session-header-layouts')

const BAR_WIDTH = 470

const header: SessionHeader = {
  title: 'One-off: verify agent host latency fixes in production',
  work: { kind: EWorkKind.Branch, branch: null },
}

const optionsOf = (fields: {
  layout: ESessionHeaderLayout
  open?: boolean
  onSessionsPress?: () => void
}): NativeStackNavigationOptions =>
  sessionHeaderOptionsOf({
    layout: fields.layout,
    header,
    details: {
      open: fields.open ?? false,
      toggle: () => undefined,
      close: () => undefined,
    },
    onSessionsPress: fields.onSessionsPress ?? (() => undefined),
    barWidth: BAR_WIDTH,
  })

const titleRendererOf = (options: NativeStackNavigationOptions): (() => ReactNode) => {
  const { headerTitle } = options
  if (typeof headerTitle !== 'function') throw new Error('expected a header title renderer')
  return () => headerTitle({ children: '' })
}

const glassPropsOf = (options: NativeStackNavigationOptions) => {
  const element = titleRendererOf(options)()
  if (!isValidElement<{ lead?: ReactNode; stretched?: boolean }>(element))
    throw new Error('expected a glass title element')
  expect(element.type).toBe(SessionTitleGlass)
  return element.props
}

const leftItemsOf = (options: NativeStackNavigationOptions) =>
  options.unstable_headerLeftItems?.({})

const firstLeftItemOf = (options: NativeStackNavigationOptions) => {
  const items = leftItemsOf(options)
  if (items === undefined || items.length === 0) throw new Error('expected a leading item')
  return items[0]
}

const fittedTitleOf = (options: NativeStackNavigationOptions) => {
  const item = firstLeftItemOf(options)
  if (item?.type !== 'custom') throw new Error('expected a custom leading item')
  if (
    !isValidElement<{ lead?: ReactNode; glassTitle: boolean; buttons: number; barWidth: number }>(
      item.element,
    )
  )
    throw new Error('expected a fitted leading title element')
  expect(item.element.type).toBe(FittedLeadingTitle)
  return item.element.props
}

const detailsItemOf = (options: NativeStackNavigationOptions) =>
  options.unstable_headerRightItems?.({})[0]

const expectDetailsFollowOpen = (options: NativeStackNavigationOptions, open: boolean) => {
  expect(detailsItemOf(options)).toMatchObject({
    type: 'button',
    icon: { type: 'sfSymbol', name: open ? 'info.circle.fill' : 'info.circle' },
    selected: open,
  })
}

describe('sessionHeaderOptionsOf Native', () => {
  const options = optionsOf({ layout: ESessionHeaderLayout.Native })

  it('forwards the title and hides the back button', () => {
    expect(options.title).toBe(header.title)
    expect(options.headerBackVisible).toBe(false)
  })

  it('renders an unstretched glass title with no lead', () => {
    const props = glassPropsOf(options)
    expect(props.stretched).toBe(false)
    expect(props.lead).toBeUndefined()
  })

  it('puts Sessions in a native leading button with the sidebar symbol', () => {
    expect(leftItemsOf(options)?.length).toBe(1)
    const item = firstLeftItemOf(options)
    expect(item).toMatchObject({
      type: 'button',
      label: 'Sessions',
      icon: { type: 'sfSymbol', name: 'sidebar.left' },
      accessibilityLabel: 'Sessions',
    })
  })

  it('opens Sessions from the native leading button', () => {
    let presses = 0
    const labelled = optionsOf({
      layout: ESessionHeaderLayout.Native,
      onSessionsPress: () => {
        presses += 1
      },
    })
    const item = firstLeftItemOf(labelled)
    if (item?.type !== 'button') throw new Error('expected a button item')
    item.onPress?.()
    expect(presses).toBe(1)
  })

  it('reflects the details card state in the trailing item', () => {
    expectDetailsFollowOpen(optionsOf({ layout: ESessionHeaderLayout.Native }), false)
    expectDetailsFollowOpen(optionsOf({ layout: ESessionHeaderLayout.Native, open: true }), true)
  })
})

const pillLayouts = [
  { layout: ESessionHeaderLayout.Inline, stretched: false },
  { layout: ESessionHeaderLayout.Stretched, stretched: true },
]

for (const { layout, stretched } of pillLayouts) {
  describe(`sessionHeaderOptionsOf ${layout}`, () => {
    const options = optionsOf({ layout })

    it('forwards the title and hides the back button', () => {
      expect(options.title).toBe(header.title)
      expect(options.headerBackVisible).toBe(false)
    })

    it('renders a glass title carrying the Sessions lead', () => {
      const props = glassPropsOf(options)
      expect(props.stretched).toBe(stretched)
      expect(isValidElement<{ onPress: () => void }>(props.lead)).toBe(true)
    })

    it('opens Sessions from the lead', () => {
      let presses = 0
      const props = glassPropsOf(
        optionsOf({
          layout,
          onSessionsPress: () => {
            presses += 1
          },
        }),
      )
      if (!isValidElement<{ onPress: () => void }>(props.lead))
        throw new Error('expected a Sessions lead')
      expect(props.lead.type).toBe(SessionsButton)
      props.lead.props.onPress()
      expect(presses).toBe(1)
    })

    it('emits no leading native item group', () => {
      expect(options.unstable_headerLeftItems).toBeUndefined()
    })

    it('reflects the details card state in the trailing item', () => {
      expectDetailsFollowOpen(optionsOf({ layout }), false)
      expectDetailsFollowOpen(optionsOf({ layout, open: true }), true)
    })
  })
}

describe('sessionHeaderOptionsOf Measured', () => {
  const options = optionsOf({ layout: ESessionHeaderLayout.Measured })

  it('forwards the title and hides the back button', () => {
    expect(options.title).toBe(header.title)
    expect(options.headerBackVisible).toBe(false)
  })

  it('blanks the native title so the leading title is the only one', () => {
    expect(options.headerTitle).toBe('')
  })

  it('puts the fitted leading title in the leading item group at the passed bar width', () => {
    expect(leftItemsOf(options)?.length).toBe(1)
    const props = fittedTitleOf(options)
    expect(props.barWidth).toBe(BAR_WIDTH)
    expect(props.buttons).toBe(1)
    expect(props.glassTitle).toBe(true)
  })

  it('carries the Sessions lead and the session title in the fitted title', () => {
    const props = fittedTitleOf(options)
    if (!isValidElement<{ onPress: () => void }>(props.lead))
      throw new Error('expected a Sessions lead')
    expect(props.lead.type).toBe(SessionsButton)
    const item = firstLeftItemOf(options)
    if (item?.type !== 'custom') throw new Error('expected a custom leading item')
    if (!isValidElement<{ title: ReactNode }>(item.element))
      throw new Error('expected a fitted leading title element')
    const title = item.element.props.title
    if (!isValidElement<{ header: SessionHeader }>(title))
      throw new Error('expected a session title element')
    expect(title.type).toBe(SessionTitle)
    expect(title.props.header).toBe(header)
  })

  it('reflects the details card state in the trailing item', () => {
    expectDetailsFollowOpen(optionsOf({ layout: ESessionHeaderLayout.Measured }), false)
    expectDetailsFollowOpen(optionsOf({ layout: ESessionHeaderLayout.Measured, open: true }), true)
  })
})

describe('sessionHeaderOptionsOf layout axis', () => {
  for (const layout of [
    ESessionHeaderLayout.Native,
    ESessionHeaderLayout.Inline,
    ESessionHeaderLayout.Stretched,
  ]) {
    it(`keeps ${layout} in the title slot, never the measured leading title`, () => {
      const options = optionsOf({ layout })
      expect(typeof options.headerTitle).toBe('function')
      const items = leftItemsOf(options) ?? []
      expect(items.some((item) => item.type === 'custom')).toBe(false)
    })
  }

  it('never gives Measured a header title renderer', () => {
    const options = optionsOf({ layout: ESessionHeaderLayout.Measured })
    expect(typeof options.headerTitle).not.toBe('function')
    expect(firstLeftItemOf(options)?.type).toBe('custom')
  })
})
