import { describe, expect, it } from 'bun:test'

import { ESettle, settleOf } from '../settle-after-keyboard'

const long = { content: 2000, viewport: 956, top: 106 }
const short = { content: 400, viewport: 956, top: 106 }

describe('settling a searchable list after the keyboard closes', () => {
  it('leaves a resting list where it is', () => {
    expect(settleOf({ ...long, offset: -106 })).toBe(ESettle.None)
    expect(settleOf({ ...long, offset: 1078 })).toBe(ESettle.None)
    expect(settleOf({ ...short, offset: -106 })).toBe(ESettle.None)
  })

  it('returns a list scrolled past its end to the end', () => {
    expect(settleOf({ ...long, offset: 1380 })).toBe(ESettle.End)
  })

  it('returns a short list to the top, below the header', () => {
    expect(settleOf({ ...short, offset: 40 })).toBe(ESettle.Top)
  })
})
