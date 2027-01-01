import { describe, expect, it } from 'bun:test'

import { unlistedDecisionsOf } from '../unlisted-decisions'
import { itemOf } from './backlog-fixtures'

const decisions = [itemOf({ number: 1 }), itemOf({ number: 2 })]

describe('the decisions a backlog still shows', () => {
  it('shows all of them when nothing above lists one', () => {
    expect(unlistedDecisionsOf({ decisions, listedAbove: [] })).toEqual(decisions)
  })

  it('leaves out the ones listed above', () => {
    expect(
      unlistedDecisionsOf({ decisions, listedAbove: [1] }).map(({ number }) => number),
    ).toEqual([2])
  })
})
