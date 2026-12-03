import { describe, expect, it } from 'bun:test'
import type { NativeStackNavigationOptions } from 'expo-router'

import { nativeSessionHeaderOptionsOf } from '../native-session-header-options'

const LONG_TITLE = 'One-off: verify agent host latency fixes in production'

const CONTROLLED_HEADER_KEYS = [
  'title',
  'headerTitle',
  'headerBackVisible',
  'headerLeft',
  'headerRight',
  'unstable_headerLeftItems',
  'unstable_headerRightItems',
] as const

const optionsOf = (fields: { title?: string; open?: boolean; onSessionsPress?: () => void } = {}) =>
  nativeSessionHeaderOptionsOf({
    title: fields.title ?? LONG_TITLE,
    renderTitle: () => 'rendered title',
    onSessionsPress: fields.onSessionsPress ?? (() => undefined),
    details: {
      open: fields.open ?? false,
      toggle: () => undefined,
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

  it('sets every header key it controls, so a stale key cannot survive a re-render', () => {
    const options = optionsOf()
    for (const key of CONTROLLED_HEADER_KEYS) expect(key in options).toBe(true)
    expect(options.headerLeft).toBeUndefined()
    expect(options.headerRight).toBeUndefined()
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
    let presses = 0
    const options = nativeSessionHeaderOptionsOf({
      title: LONG_TITLE,
      renderTitle: () => 'rendered title',
      onSessionsPress: () => undefined,
      details: {
        open: false,
        toggle: () => {
          presses += 1
        },
        close: () => undefined,
      },
    })
    const item = options.unstable_headerRightItems?.({})[0]
    if (item?.type !== 'button') throw new Error('expected a button item')
    item.onPress?.()
    expect(presses).toBe(1)
  })

  it('emits the sidebar symbol as a leading item', () => {
    expect(optionsOf().unstable_headerLeftItems?.({})).toMatchObject([
      {
        type: 'button',
        icon: { type: 'sfSymbol', name: 'sidebar.left' },
        accessibilityLabel: 'Sessions',
      },
    ])
  })

  it('opens Sessions from the leading item', () => {
    let presses = 0
    const options = optionsOf({
      onSessionsPress: () => {
        presses += 1
      },
    })
    const item = options.unstable_headerLeftItems?.({})[0]
    if (item?.type !== 'button') throw new Error('expected a button item')
    item.onPress?.()
    expect(presses).toBe(1)
  })
})
