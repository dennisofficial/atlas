import { describe, expect, it } from 'bun:test'

import { EResourceState } from '../../settings/api-resource-state'
import { EPull, pullAfter } from '../use-pull-refresh'

const after = (states: EResourceState[]): EPull =>
  states.reduce<EPull>((pull, state) => pullAfter({ pull, state }), EPull.Asked)

describe('pull to refresh', () => {
  it('keeps spinning until the reload it asked for has started', () => {
    expect(after([EResourceState.Ready])).toBe(EPull.Asked)
  })

  it('stops when the reload ends, also when it fails', () => {
    expect(after([EResourceState.Ready, EResourceState.Loading, EResourceState.Ready])).toBe(
      EPull.Idle,
    )
    expect(after([EResourceState.Loading, EResourceState.Failed])).toBe(EPull.Idle)
  })

  it('ignores a reload that nobody pulled for', () => {
    expect(pullAfter({ pull: EPull.Idle, state: EResourceState.Loading })).toBe(EPull.Idle)
  })
})
