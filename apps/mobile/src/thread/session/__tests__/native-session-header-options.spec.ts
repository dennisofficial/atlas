import { describe, expect, it } from 'bun:test'
import type { NativeStackNavigationOptions } from 'expo-router'

import {
  nativeSessionHeaderOptionsOf,
  type TSessionsHeaderControl,
} from '../native-session-header-options'

const LONG_TITLE = 'One-off: verify agent host latency fixes in production'

const optionsOf = (
  fields: { title?: string; open?: boolean; sessions?: TSessionsHeaderControl } = {},
) =>
  nativeSessionHeaderOptionsOf({
    title: fields.title ?? LONG_TITLE,
    renderTitle: () => 'rendered title',
    sessions: fields.sessions ?? { kind: 'none' },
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
      sessions: { kind: 'none' },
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

  it('emits no leading item when the pill carries Sessions', () => {
    expect(optionsOf({ sessions: { kind: 'none' } }).unstable_headerLeftItems).toBeUndefined()
  })

  it('emits the sidebar symbol as a leading item when Sessions is its own button', () => {
    const options = optionsOf({ sessions: { kind: 'item', onPress: () => undefined } })
    expect(options.unstable_headerLeftItems?.({})[0]).toMatchObject({
      type: 'button',
      icon: { type: 'sfSymbol', name: 'sidebar.left' },
      accessibilityLabel: 'Sessions',
    })
  })

  it('opens Sessions from the leading item', () => {
    let presses = 0
    const options = optionsOf({
      sessions: {
        kind: 'item',
        onPress: () => {
          presses += 1
        },
      },
    })
    const item = options.unstable_headerLeftItems?.({})[0]
    if (item?.type !== 'button') throw new Error('expected a button item')
    item.onPress?.()
    expect(presses).toBe(1)
  })
})
