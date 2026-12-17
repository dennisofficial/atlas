import { describe, expect, it } from 'bun:test'
import { ESidebarDensity } from '@dltech/atlas-client/stream'

import { ESessionsListLayout } from '../../layout/posture'
import {
  drawerBarItemsOf,
  drawerSearchBarPropsOf,
  usesNativeSearchOf,
} from '../drawer-header-items'
import type { HeaderBarButtonItem } from 'react-native-screens'

const noop = () => {}

const barItemsOf = (overrides: Partial<Parameters<typeof drawerBarItemsOf>[0]> = {}) =>
  drawerBarItemsOf({
    density: ESidebarDensity.Comfortable,
    onDensity: noop,
    onNewSession: noop,
    onOpenArchive: noop,
    ...overrides,
  })

describe('drawerSearchBarPropsOf', () => {
  it('asks for the round glass search button that expands into the field', () => {
    expect(drawerSearchBarPropsOf()).toEqual({
      allowToolbarIntegration: false,
      autoCapitalize: 'none',
      placeholder: 'Search',
      placement: 'integratedButton',
    })
  })
})

describe('usesNativeSearchOf', () => {
  it('keeps the native bar search off the fixed panel, which cannot fit it', () => {
    expect(usesNativeSearchOf({ listLayout: ESessionsListLayout.Panel })).toBe(false)
  })

  it('keeps the native bar search on every other layout', () => {
    expect(usesNativeSearchOf({ listLayout: ESessionsListLayout.Stacked })).toBe(true)
    expect(usesNativeSearchOf({ listLayout: ESessionsListLayout.Overlay })).toBe(true)
  })
})

const buttonLabelsOf = (items: readonly HeaderBarButtonItem[]): string[] =>
  items.flatMap((item) =>
    item.type === 'button' && item.accessibilityLabel !== undefined
      ? [item.accessibilityLabel]
      : [],
  )

describe('drawerBarItemsOf', () => {
  it('offers the archive beside the plus button on the right', () => {
    const { right } = barItemsOf()
    expect(buttonLabelsOf(right)).toEqual(['Archived sessions', 'New session'])
  })

  it('runs the new session action when the plus button is pressed', () => {
    let pressed = 0
    const { right } = barItemsOf({
      onNewSession: () => {
        pressed += 1
      },
    })
    const item = right.find(
      (candidate) => candidate.type === 'button' && candidate.accessibilityLabel === 'New session',
    )
    if (item?.type !== 'button') throw new Error('new session item is not a button')
    item.onPress()
    expect(pressed).toBe(1)
  })

  it('runs the archive action from the archive button', () => {
    let opened = 0
    const { right } = barItemsOf({
      onOpenArchive: () => {
        opened += 1
      },
    })
    const item = right.find(
      (candidate) =>
        candidate.type === 'button' && candidate.accessibilityLabel === 'Archived sessions',
    )
    if (item?.type !== 'button') throw new Error('archive item is not a button')
    item.onPress()
    expect(opened).toBe(1)
  })

  const densityMenuOf = (items: readonly HeaderBarButtonItem[]) => {
    const item = items[0]
    if (item?.type !== 'menu') throw new Error('view options item is not a menu')
    return item
  }

  const choicesOf = (items: readonly HeaderBarButtonItem[]) =>
    densityMenuOf(items).menu.items.flatMap((choice) =>
      choice.type === 'action' ? [{ title: choice.title, state: choice.state }] : [],
    )

  it('puts the view options menu first, before the archive, with the density choices', () => {
    const { right } = barItemsOf()
    const item = densityMenuOf(right)
    expect(item.accessibilityLabel).toBe('View options')
    expect(item.menu.title).toBe('Session density')
    expect(item.menu.singleSelection).toBe(true)
    expect(choicesOf(right)).toEqual([
      { title: 'Comfortable', state: 'on' },
      { title: 'Compact', state: 'off' },
    ])
  })

  it('checks the density the list shows', () => {
    const { right } = barItemsOf({ density: ESidebarDensity.Compact })
    expect(choicesOf(right)).toEqual([
      { title: 'Comfortable', state: 'off' },
      { title: 'Compact', state: 'on' },
    ])
  })

  it('sets the density picked in the menu', () => {
    const picked: ESidebarDensity[] = []
    const { right } = barItemsOf({ onDensity: (density) => picked.push(density) })
    const compact = densityMenuOf(right).menu.items[1]
    if (compact?.type !== 'action') throw new Error('compact choice is not an action')
    compact.onPress()
    expect(picked).toEqual([ESidebarDensity.Compact])
  })
})
