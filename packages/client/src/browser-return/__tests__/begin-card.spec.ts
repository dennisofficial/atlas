import { EReturnResult } from '@dltech/atlas-core'
import { EMcpOauthBeginOutcome } from '@dltech/atlas-wire/web'
import { describe, expect, it } from 'bun:test'

import { beginCardSignIn, cardOutcomeOf, type CardBeginAnswer } from '../begin-card'
import { createCardStates } from '../card-states'
import { createReturnStore } from '../store'

const startUrlOf = (state: string): string => `https://api.byatlas.io/return/start/${state}`

const harness = (answer: CardBeginAnswer | Error) => {
  const states = createCardStates()
  const returns = createReturnStore()
  const opened: string[] = []
  const run = (key: string) =>
    beginCardSignIn({
      key,
      states,
      returns,
      begin: async () => {
        if (answer instanceof Error) throw answer
        return answer
      },
      open: (url) => {
        opened.push(url)
      },
    })
  return { states, returns, opened, run }
}

describe('beginning a card sign-in on tap', () => {
  it('opens the fresh link and keeps its state for the card', async () => {
    const link = startUrlOf('st_fresh')
    const { states, opened, run } = harness({
      outcome: EMcpOauthBeginOutcome.Redirect,
      authorizationUrl: link,
    })

    await run('card-1')

    expect(opened).toEqual([link])
    expect(states.stateOf('card-1')).toBe('st_fresh')
  })

  it('remembers the state before it opens, so the card sees a return at once', async () => {
    const states = createCardStates()
    const seen: (string | undefined)[] = []
    await beginCardSignIn({
      key: 'card-2',
      states,
      returns: createReturnStore(),
      begin: async () => ({
        outcome: EMcpOauthBeginOutcome.Redirect,
        authorizationUrl: startUrlOf('st_order'),
      }),
      open: () => {
        seen.push(states.stateOf('card-2'))
      },
    })

    expect(seen).toEqual(['st_order'])
  })

  it('shows a connected card without opening anything', async () => {
    const { states, returns, opened, run } = harness({ outcome: EMcpOauthBeginOutcome.Connected })

    await run('card-3')

    expect(opened).toEqual([])
    expect(cardOutcomeOf({ key: 'card-3', durable: undefined, states, returns })).toEqual({
      result: EReturnResult.Connected,
    })
  })

  it('fails the card with the reason an unsupported answer carries', async () => {
    const { states, returns, opened, run } = harness({
      outcome: EMcpOauthBeginOutcome.Unsupported,
      reason: 'posthog is not set up for this session',
    })

    await run('card-4')

    expect(opened).toEqual([])
    expect(cardOutcomeOf({ key: 'card-4', durable: undefined, states, returns })).toEqual({
      result: EReturnResult.Failed,
      reason: 'posthog is not set up for this session',
    })
  })

  it('fails the card when the api cannot be reached', async () => {
    const { states, returns, run } = harness(new Error('offline'))

    await run('card-5')

    expect(cardOutcomeOf({ key: 'card-5', durable: undefined, states, returns })?.result).toBe(
      EReturnResult.Failed,
    )
  })
})

describe('the outcome of a card', () => {
  it('is nothing until the card begins', () => {
    expect(
      cardOutcomeOf({
        key: 'card-6',
        durable: undefined,
        states: createCardStates(),
        returns: createReturnStore(),
      }),
    ).toBeUndefined()
  })

  it('reads the return that came back for the state the card began', () => {
    const states = createCardStates()
    const returns = createReturnStore()
    states.remember({ key: 'card-7', state: 'st_back' })
    returns.remember({ state: 'st_back', outcome: { result: EReturnResult.Connected } })

    expect(cardOutcomeOf({ key: 'card-7', durable: undefined, states, returns })).toEqual({
      result: EReturnResult.Connected,
    })
  })

  it('ignores a return that belongs to another card', () => {
    const states = createCardStates()
    const returns = createReturnStore()
    states.remember({ key: 'card-8', state: 'st_mine' })
    returns.remember({ state: 'st_other', outcome: { result: EReturnResult.Connected } })

    expect(cardOutcomeOf({ key: 'card-8', durable: undefined, states, returns })).toBeUndefined()
  })

  it('prefers the durable result', () => {
    const states = createCardStates()
    const returns = createReturnStore()
    states.remember({ key: 'card-9', state: 'st_durable' })
    returns.remember({ state: 'st_durable', outcome: { result: EReturnResult.Connected } })
    const durable = { result: EReturnResult.Failed, reason: 'denied' }

    expect(cardOutcomeOf({ key: 'card-9', durable, states, returns })).toEqual(durable)
  })
})
