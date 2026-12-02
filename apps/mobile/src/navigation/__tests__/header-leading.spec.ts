import { describe, expect, it } from 'bun:test'

import type { TBarRoom } from '../bar-room'
import {
  HEADER_BUTTON_SLOT,
  HEADER_BUTTON_WIDTH,
  HEADER_EDGE_SLACK,
  HEADER_FIT_SPARE,
  HEADER_GLASS_INSET,
  HEADER_ITEM_GAP,
  HEADER_TITLE_MIN_WIDTH,
  fittedTitleWidthOf,
  leadingTitleWidthOf,
  titleSlotTrailingInsetOf,
  unmeasuredTitleWidthOf,
} from '../header-leading'

describe('leadingTitleWidthOf', () => {
  it('gives the title the bar width left after the buttons', () => {
    expect(leadingTitleWidthOf({ barWidth: 470, buttons: 2 })).toBe(
      470 - HEADER_BUTTON_SLOT * 2 - HEADER_EDGE_SLACK,
    )
  })

  it('fits a lone glass title inside the bar of a closed Duo', () => {
    const barWidth = 466
    const barMargins = 2 * 16
    const glassInset = 8
    const pill = leadingTitleWidthOf({ barWidth, buttons: 0 }) + glassInset
    expect(pill).toBeLessThanOrEqual(barWidth - barMargins)
    expect(barWidth - barMargins - pill).toBeLessThanOrEqual(16)
  })

  it('never shrinks the title below its minimum on a very narrow window', () => {
    expect(leadingTitleWidthOf({ barWidth: 200, buttons: 2 })).toBe(HEADER_TITLE_MIN_WIDTH)
  })
})

const roomOf = (room: Partial<TBarRoom>): TBarRoom => ({
  barWidth: 393,
  leading: 16,
  trailing: 16,
  safeLeading: 0,
  safeTrailing: 0,
  occludedLeading: 0,
  occludedTrailing: 0,
  ...room,
})

describe('fittedTitleWidthOf', () => {
  it('ends the open-portrait pill a full spare before the Details button', () => {
    const room = roomOf({ barWidth: 669, leading: 20, trailing: 20, occludedTrailing: 144 })
    const pillEnd = room.leading + fittedTitleWidthOf({ room, buttons: 1 }) + HEADER_GLASS_INSET
    const detailsStart = room.barWidth - room.occludedTrailing - HEADER_BUTTON_WIDTH
    expect(detailsStart - HEADER_ITEM_GAP - pillEnd).toBe(HEADER_FIT_SPARE)
  })

  it('ends before the status cluster that an open Duo in portrait reports as an occlusion', () => {
    const room = roomOf({ barWidth: 669, leading: 20, trailing: 20, occludedTrailing: 144 })
    expect(fittedTitleWidthOf({ room, buttons: 1 })).toBe(
      669 - 20 - 144 - HEADER_BUTTON_SLOT - HEADER_GLASS_INSET - HEADER_FIT_SPARE,
    )
  })

  it('leaves the title the bar width minus the margins, the buttons and the glass', () => {
    expect(fittedTitleWidthOf({ room: roomOf({}), buttons: 2 })).toBe(
      393 - 16 - 16 - HEADER_BUTTON_SLOT * 2 - HEADER_GLASS_INSET - HEADER_FIT_SPARE,
    )
  })

  it('subtracts the side column that a closed Duo reports as a trailing margin', () => {
    const room = roomOf({ barWidth: 382, trailing: 84 })
    expect(fittedTitleWidthOf({ room, buttons: 1 })).toBe(
      382 - 16 - 84 - HEADER_BUTTON_SLOT - HEADER_GLASS_INSET - HEADER_FIT_SPARE,
    )
  })

  it('keeps a pill inside the room of a closed Duo', () => {
    const room = roomOf({ barWidth: 382, trailing: 84 })
    const pill = fittedTitleWidthOf({ room, buttons: 1 }) + HEADER_GLASS_INSET
    expect(pill + HEADER_BUTTON_SLOT).toBeLessThanOrEqual(
      room.barWidth - room.leading - room.trailing,
    )
  })

  it('uses the safe area when it is wider than the layout margin', () => {
    const room = roomOf({ leading: 8, safeLeading: 59, trailing: 8, safeTrailing: 59 })
    expect(fittedTitleWidthOf({ room, buttons: 0 })).toBe(
      393 - 59 - 59 - HEADER_GLASS_INSET - HEADER_FIT_SPARE,
    )
  })

  it('never shrinks the title below its minimum', () => {
    expect(fittedTitleWidthOf({ room: roomOf({ barWidth: 200 }), buttons: 2 })).toBe(
      HEADER_TITLE_MIN_WIDTH,
    )
  })
})

describe('unmeasuredTitleWidthOf', () => {
  it('starts at the minimum before any bar has reported its room', () => {
    expect(
      unmeasuredTitleWidthOf({ barWidth: 382, lastRoom: null, buttons: 1, safeStart: true }),
    ).toBe(HEADER_TITLE_MIN_WIDTH)
  })

  it('starts at the minimum when the last room was measured for another bar width', () => {
    const lastRoom = roomOf({ barWidth: 669, leading: 20, trailing: 20 })
    expect(unmeasuredTitleWidthOf({ barWidth: 453, lastRoom, buttons: 1, safeStart: true })).toBe(
      HEADER_TITLE_MIN_WIDTH,
    )
  })

  it('fits the last measured room of the same bar, so the first layout cannot overflow', () => {
    const lastRoom = roomOf({ barWidth: 382, trailing: 84 })
    expect(unmeasuredTitleWidthOf({ barWidth: 382, lastRoom, buttons: 1, safeStart: true })).toBe(
      fittedTitleWidthOf({ room: lastRoom, buttons: 1 }),
    )
  })

  it('keeps the window estimate when no bar has reported its room', () => {
    expect(unmeasuredTitleWidthOf({ barWidth: 453, lastRoom: null, buttons: 1 })).toBe(
      leadingTitleWidthOf({ barWidth: 453, buttons: 1 }),
    )
  })

  it('never guesses wider than a narrow room measured for the same bar', () => {
    const lastRoom = roomOf({ barWidth: 453, leading: 16, trailing: 144 })
    expect(unmeasuredTitleWidthOf({ barWidth: 453, lastRoom, buttons: 1 })).toBe(
      fittedTitleWidthOf({ room: lastRoom, buttons: 1 }),
    )
  })

  it('never guesses wider than a narrow room measured for another bar', () => {
    const lastRoom = roomOf({ barWidth: 382, leading: 16, trailing: 84 })
    expect(unmeasuredTitleWidthOf({ barWidth: 453, lastRoom, buttons: 1 })).toBe(
      fittedTitleWidthOf({ room: lastRoom, buttons: 1 }),
    )
  })
})

describe('titleSlotTrailingInsetOf', () => {
  it('ends an open-portrait title pill one spare before the Details button gap', () => {
    const room = roomOf({ barWidth: 669, leading: 20, trailing: 20, occludedTrailing: 144 })
    const pillEnd = room.barWidth - room.trailing - titleSlotTrailingInsetOf({ room, buttons: 1 })
    const detailsStart = room.barWidth - room.occludedTrailing - HEADER_BUTTON_WIDTH
    expect(detailsStart - HEADER_ITEM_GAP - pillEnd).toBe(HEADER_FIT_SPARE)
  })

  it('keeps only the spare when the buttons sit in the side column', () => {
    const room = roomOf({ barWidth: 466, trailing: 84, safeTrailing: 84 })
    expect(titleSlotTrailingInsetOf({ room, buttons: 0 })).toBe(HEADER_FIT_SPARE)
  })
})
