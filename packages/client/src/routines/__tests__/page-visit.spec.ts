import { describe, expect, it } from 'bun:test'

import { PAGE_VISIT_GAP_MS, pageVisitFrom, pageVisitOf } from '../page-visit'

const NOW = Date.parse('2027-01-01T12:00:00.000Z')
const AT = '2027-01-01T08:00:00.000Z'

describe('the last visit of a page', () => {
  it('has no point to count from on the first visit', () => {
    expect(pageVisitOf({ stored: null, now: NOW })).toEqual({
      since: null,
      seenAt: new Date(NOW).toISOString(),
    })
  })

  it('keeps the same point during one visit and moves it on the next', () => {
    const first = pageVisitOf({ stored: null, now: NOW })
    const again = pageVisitOf({ stored: first, now: NOW + 1000 })
    const next = pageVisitOf({ stored: again, now: NOW + 1000 + PAGE_VISIT_GAP_MS })

    expect(again.since).toBeNull()
    expect(next.since).toBe(again.seenAt)
  })

  it('ignores a stored value it does not know', () => {
    expect(pageVisitFrom('{"seenAt":1}')).toBeNull()
    expect(pageVisitFrom('nonsense')).toBeNull()
    expect(pageVisitFrom(JSON.stringify({ since: null, seenAt: AT }))).toEqual({
      since: null,
      seenAt: AT,
    })
  })
})
