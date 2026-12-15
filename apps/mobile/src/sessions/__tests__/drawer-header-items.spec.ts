import { describe, expect, it } from 'bun:test'

import { ESessionsListLayout } from '../../layout/posture'
import {
  drawerBarItemsOf,
  drawerSearchBarPropsOf,
  usesNativeSearchOf,
} from '../drawer-header-items'
import type { HeaderBarButtonItem } from 'react-native-screens'

const noop = () => {}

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
    const { right } = drawerBarItemsOf({ onNewSession: noop, onOpenArchive: noop })
    expect(buttonLabelsOf(right)).toEqual(['Archived sessions', 'New session'])
  })

  it('runs the new session action when the plus button is pressed', () => {
    let pressed = 0
    const { right } = drawerBarItemsOf({
      onNewSession: () => {
        pressed += 1
      },
      onOpenArchive: noop,
    })
    const item = right[1]
    if (item?.type !== 'button') throw new Error('new session item is not a button')
    item.onPress()
    expect(pressed).toBe(1)
  })

  it('runs the archive action from the archive button', () => {
    let opened = 0
    const { right } = drawerBarItemsOf({
      onNewSession: noop,
      onOpenArchive: () => {
        opened += 1
      },
    })
    const item = right[0]
    if (item?.type !== 'button') throw new Error('archive item is not a button')
    item.onPress()
    expect(opened).toBe(1)
  })
})
