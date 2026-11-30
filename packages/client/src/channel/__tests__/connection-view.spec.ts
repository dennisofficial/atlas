import { describe, expect, it } from 'bun:test'

import { EConnectionView, isTransitioning, wakesOnSend } from '../connection-view'

describe('view predicates', () => {
  it('wakes on send only while the container is away', () => {
    const waking = Object.values(EConnectionView).filter(wakesOnSend)
    expect(waking.sort()).toEqual(
      [
        EConnectionView.Disconnected,
        EConnectionView.Parked,
        EConnectionView.Updating,
        EConnectionView.Waking,
      ].sort(),
    )
  })

  it('treats waking, reconnecting and updating as transitions', () => {
    const moving = Object.values(EConnectionView).filter(isTransitioning)
    expect(moving.sort()).toEqual(
      [EConnectionView.Reconnecting, EConnectionView.Updating, EConnectionView.Waking].sort(),
    )
  })
})
