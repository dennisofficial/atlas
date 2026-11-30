import { describe, expect, it } from 'bun:test'

import { cardStates, createCardStates } from '../card-states'

describe('the card attempt map', () => {
  it('reads back the state a card began', () => {
    const states = createCardStates()
    states.remember({ key: 'card-a', state: 'state-a' })

    expect(states.stateOf('card-a')).toBe('state-a')
  })

  it('reads nothing for a card that never began', () => {
    expect(createCardStates().stateOf('card-b')).toBeUndefined()
  })

  it('keeps the newest state of a card', () => {
    const states = createCardStates()
    states.remember({ key: 'card-c', state: 'first' })
    states.remember({ key: 'card-c', state: 'second' })

    expect(states.stateOf('card-c')).toBe('second')
  })

  it('tells a subscriber about each attempt until it unsubscribes', () => {
    const states = createCardStates()
    let changes = 0
    const stop = states.subscribe(() => {
      changes += 1
    })

    states.remember({ key: 'card-d', state: 'one' })
    stop()
    states.remember({ key: 'card-d', state: 'two' })

    expect(changes).toBe(1)
  })

  it('keeps one map for every card of a tab', () => {
    cardStates.remember({ key: 'card-shared', state: 'state-shared' })

    expect(cardStates.stateOf('card-shared')).toBe('state-shared')
  })
})
