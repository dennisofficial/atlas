import { describe, expect, it } from 'bun:test'

import { EPlanStatus } from '@dltech/atlas-core'

import {
  earlierLabelOf,
  planCountOf,
  planDoneLabelOf,
  settledLabelOf,
  turnsLabelOf,
} from '../details-model'

describe('details model', () => {
  it('labels turns and plan counts', () => {
    expect(turnsLabelOf(1)).toBe('1 turn')
    expect(turnsLabelOf(3)).toBe('3 turns')
    expect(planCountOf([{ status: EPlanStatus.Completed }, { status: EPlanStatus.Pending }])).toBe(
      '1/2',
    )
    expect(planDoneLabelOf({ hidden: 3, expanded: false })).toBe('3 earlier done')
    expect(earlierLabelOf({ hidden: 2, failed: true })).toBe('+2 earlier, one failed')
  })

  it('labels the settled toggle', () => {
    expect(settledLabelOf({ collapsed: 2, expanded: false, failed: true })).toBe(
      '2 settled, one failed',
    )
  })
})
