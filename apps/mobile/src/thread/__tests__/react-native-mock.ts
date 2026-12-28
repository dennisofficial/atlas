import {
  EColorScheme,
  EFontFamily,
  EFontWeight,
  ETextRole,
  semantic,
} from '@dltech/atlas-ui/tokens'
import { createElement, type ReactNode, useEffect } from 'react'

type LayoutEvent = { nativeEvent: { layout: { width: number; height: number } } }

export const reactNativeMock = () => ({
  Linking: { openURL: async () => undefined },
  ScrollView: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  useWindowDimensions: () => ({ width: 440, height: 956 }),
  AppState: {
    addEventListener: () => ({ remove: () => undefined }),
    currentState: 'active',
  },
  Pressable: ({
    accessibilityLabel,
    disabled,
    onPress,
    children,
  }: {
    accessibilityLabel?: string
    disabled?: boolean
    onPress?: () => void
    children?: ReactNode
  }) =>
    createElement(
      'button',
      { 'aria-label': accessibilityLabel, disabled, onClick: onPress, type: 'button' },
      children,
    ),
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
  View: ({
    children,
    onLayout,
  }: {
    children?: ReactNode
    onLayout?: (event: LayoutEvent) => void
  }) => {
    useEffect(() => {
      onLayout?.({ nativeEvent: { layout: { width: 300, height: 300 } } })
    }, [onLayout])
    return createElement('div', null, children)
  },
})

export const uiNativeMock = () => ({
  EFontFamily,
  EFontWeight,
  ETextRole,
  ETextTone: { Muted: 'muted', Destructive: 'destructive' },
  Icon: () => null,
  Spinner: () => null,
  Text: ({
    children,
    tone,
    selectable,
  }: {
    children?: ReactNode
    tone?: string
    selectable?: boolean
  }) => createElement('span', { 'data-tone': tone, 'data-selectable': selectable }, children),
  useTheme: () => semantic[EColorScheme.Dark],
  withAlpha: () => 'transparent',
})

export const lucideNativeMock = () => ({
  ArrowUpRight: () => null,
  ChevronDown: () => null,
  ClockArrowDown: () => null,
  ExternalLink: () => null,
  X: () => null,
})
