import { describe, expect, it } from 'bun:test'
import type { NativeStackNavigationOptions } from 'expo-router'
import { isValidElement, type ReactNode } from 'react'

import { ESessionHeaderLayout } from '../../../labs/header/session-header-layout'
import type { TBarRoom } from '../../../navigation/bar-room'
import { HEADER_BUTTON_SLOT, HEADER_FIT_SPARE } from '../../../navigation/header-leading'
import {
  BAR_WIDTH,
  expectDetailsFollowOpen,
  fittedTitleOf,
  firstLeftItemOf,
  glassPropsOf,
  header,
  leftItemsOf,
  SessionTitle,
  SessionsButton,
} from './session-header-layout-harness'

const { sessionHeaderOptionsOf } = await import('../session-header-layouts')

const COLUMN_ROOM: TBarRoom = {
  barWidth: 466,
  leading: 20,
  trailing: 84,
  safeLeading: 0,
  safeTrailing: 84,
  occludedLeading: 0,
  occludedTrailing: 0,
}

const OPEN_PORTRAIT_ROOM: TBarRoom = {
  barWidth: 669,
  leading: 20,
  trailing: 20,
  safeLeading: 0,
  safeTrailing: 0,
  occludedLeading: 0,
  occludedTrailing: 144,
}

const optionsOf = (fields: {
  layout: ESessionHeaderLayout
  open?: boolean
  onSessionsPress?: () => void
  sideColumn?: boolean
  room?: TBarRoom | null
}) =>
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
    sideColumn: fields.sideColumn ?? true,
    room: fields.room === undefined ? COLUMN_ROOM : fields.room,
  })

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
    expect(firstLeftItemOf(options)).toMatchObject({
      type: 'button',
      label: 'Sessions',
      icon: { type: 'sfSymbol', name: 'sidebar.left' },
      accessibilityLabel: 'Sessions',
    })
  })

  it('opens Sessions from the native leading button', () => {
    let presses = 0
    const item = firstLeftItemOf(
      optionsOf({
        layout: ESessionHeaderLayout.Native,
        onSessionsPress: () => {
          presses += 1
        },
      }),
    )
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
    expect(props.safeStart).toBe(true)
    expect(props.fill).toBe(true)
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
    if (!isValidElement<{ header: unknown }>(title)) throw new Error('expected a session title')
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

describe('sessionHeaderOptionsOf in open portrait, where Details sits in the bar', () => {
  const openPortrait = (room: TBarRoom | null) =>
    optionsOf({ layout: ESessionHeaderLayout.Measured, sideColumn: false, room })

  it('puts Measured in the title slot, so it can never move into the overflow menu', () => {
    const options = openPortrait(OPEN_PORTRAIT_ROOM)
    expect(typeof options.headerTitle).toBe('function')
    expect(options.unstable_headerLeftItems).toBeUndefined()
  })

  it('stretches the pill and ends it before the Details button and the status cluster', () => {
    const props = glassPropsOf(openPortrait(OPEN_PORTRAIT_ROOM))
    expect(props.stretched).toBe(true)
    expect(props.trailingInset).toBe(144 - 20 + HEADER_BUTTON_SLOT + HEADER_FIT_SPARE)
  })

  it('carries the Sessions lead inside the pill', () => {
    const props = glassPropsOf(openPortrait(OPEN_PORTRAIT_ROOM))
    if (!isValidElement<{ onPress: () => void }>(props.lead))
      throw new Error('expected a Sessions lead')
    expect(props.lead.type).toBe(SessionsButton)
  })

  it('keeps a content-sized pill until the bar reports its room', () => {
    const props = glassPropsOf(openPortrait(null))
    expect(props.stretched).toBe(false)
    expect(props.trailingInset).toBe(0)
  })

  it('keeps the Details item in the bar', () => {
    expectDetailsFollowOpen(openPortrait(OPEN_PORTRAIT_ROOM), false)
  })
})

describe('sessionHeaderOptionsOf across a fold', () => {
  const mergedOptionsOf = (
    held: NativeStackNavigationOptions,
    next: NativeStackNavigationOptions,
  ): NativeStackNavigationOptions => ({ ...held, ...next })

  it('drops the folded leading pill once the phone opens to portrait', () => {
    const merged = mergedOptionsOf(
      optionsOf({ layout: ESessionHeaderLayout.Measured, sideColumn: true }),
      optionsOf({
        layout: ESessionHeaderLayout.Measured,
        sideColumn: false,
        room: OPEN_PORTRAIT_ROOM,
      }),
    )
    expect(merged.unstable_headerLeftItems).toBeUndefined()
    expect(typeof merged.headerTitle).toBe('function')
  })

  it('drops the native Sessions item after switching from Native to Stretched', () => {
    const merged = mergedOptionsOf(
      optionsOf({ layout: ESessionHeaderLayout.Native }),
      optionsOf({ layout: ESessionHeaderLayout.Stretched }),
    )
    expect(merged.unstable_headerLeftItems).toBeUndefined()
  })

  it('brings the leading pill back when the phone folds again', () => {
    const merged = mergedOptionsOf(
      optionsOf({
        layout: ESessionHeaderLayout.Measured,
        sideColumn: false,
        room: OPEN_PORTRAIT_ROOM,
      }),
      optionsOf({ layout: ESessionHeaderLayout.Measured, sideColumn: true }),
    )
    expect(merged.headerTitle).toBe('')
    expect(firstLeftItemOf(merged)?.type).toBe('custom')
  })
})
