import { describe, expect, it } from 'bun:test'
import type { NativeStackNavigationOptions } from 'expo-router'

import { nativeSessionHeaderOptionsOf } from '../native-session-header-options'

const LONG_TITLE = 'One-off: verify agent host latency fixes in production'

const optionsOf = (
  fields: { title?: string; open?: boolean; presses?: { sessions: number; details: number } } = {},
) =>
  nativeSessionHeaderOptionsOf({
    title: fields.title ?? LONG_TITLE,
    renderTitle: () => 'rendered title',
    onSessionsPress: () => {
      if (fields.presses) fields.presses.sessions += 1
    },
    details: {
      open: fields.open ?? false,
      toggle: () => {
        if (fields.presses) fields.presses.details += 1
      },
      close: () => undefined,
    },
  })

const titleOf = (options: NativeStackNavigationOptions): unknown => {
  const headerTitle = options.headerTitle
  if (typeof headerTitle !== 'function') throw new Error('expected a renderer')
  return headerTitle({ children: '' })
}

describe('nativeSessionHeaderOptionsOf', () => {
  it('keeps the long session title as the native title', () => {
    expect(optionsOf().title).toBe(LONG_TITLE)
  })

  it('renders the passed title in UIKit titleView and forwards its output', () => {
    expect(titleOf(optionsOf())).toBe('rendered title')
  })

  it('hides the back button', () => {
    expect(optionsOf().headerBackVisible).toBe(false)
  })

  it('puts only a native Sessions symbol in the leading items', () => {
    const items = optionsOf().unstable_headerLeftItems?.({})
    expect(items).toHaveLength(1)
    expect(items?.[0]).toMatchObject({
      type: 'button',
      label: 'Sessions',
      accessibilityLabel: 'Sessions',
      icon: { type: 'sfSymbol', name: 'sidebar.left' },
    })
    expect(items?.some((item) => item.type === 'custom')).toBe(false)
  })

  it('opens the sessions drawer from the native Sessions item', () => {
    const presses = { sessions: 0, details: 0 }
    const item = optionsOf({ presses }).unstable_headerLeftItems?.({})[0]
    if (item?.type !== 'button') throw new Error('expected a button item')
    item.onPress?.()
    expect(presses.sessions).toBe(1)
  })

  it('shows the outline details symbol while the card is closed', () => {
    expect(optionsOf({ open: false }).unstable_headerRightItems?.({})[0]).toMatchObject({
      type: 'button',
      icon: { type: 'sfSymbol', name: 'info.circle' },
      selected: false,
    })
  })

  it('shows the filled details symbol while the card is open', () => {
    expect(optionsOf({ open: true }).unstable_headerRightItems?.({})[0]).toMatchObject({
      icon: { type: 'sfSymbol', name: 'info.circle.fill' },
      selected: true,
    })
  })

  it('toggles the details card from the native item', () => {
    const presses = { sessions: 0, details: 0 }
    const item = optionsOf({ presses }).unstable_headerRightItems?.({})[0]
    if (item?.type !== 'button') throw new Error('expected a button item')
    item.onPress?.()
    expect(presses.details).toBe(1)
  })

  it('adds no custom leading or trailing controls', () => {
    const options = optionsOf()
    expect(options.headerLeft).toBeUndefined()
    expect(options.headerRight).toBeUndefined()
  })
})
