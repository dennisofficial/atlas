import { createElement, type ReactNode, useEffect } from 'react'

type LayoutEvent = { nativeEvent: { layout: { width: number; height: number } } }

export const reactNativeMock = () => ({
  AppState: {
    addEventListener: () => ({ remove: () => undefined }),
    currentState: 'active',
  },
  Pressable: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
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
