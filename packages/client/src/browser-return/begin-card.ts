import {
  EReturnResult,
  EReturnSurface,
  returnOutcomeOf,
  stateOfStartLink,
  type ReturnOutcome,
} from '@dltech/atlas-core'
import { EMcpOauthBeginOutcome, EMcpOauthReturnSurface } from '@dltech/atlas-wire/web'

import { cardStates, type CardStates } from './card-states'
import { browserReturns, type ReturnStore } from './store'

export { EMcpOauthBeginOutcome as ECardBeginOutcome, EMcpOauthReturnSurface as ECardSurface }

const SURFACES: Record<EReturnSurface, EMcpOauthReturnSurface> = {
  [EReturnSurface.Web]: EMcpOauthReturnSurface.Web,
  [EReturnSurface.Desktop]: EMcpOauthReturnSurface.Desktop,
  [EReturnSurface.Ios]: EMcpOauthReturnSurface.Ios,
  [EReturnSurface.Tui]: EMcpOauthReturnSurface.Tui,
}

export const cardSurfaceOf = (surface: EReturnSurface): EMcpOauthReturnSurface => SURFACES[surface]

export type CardBeginAnswer =
  | { outcome: EMcpOauthBeginOutcome.Redirect; authorizationUrl: string }
  | { outcome: EMcpOauthBeginOutcome.Connected }
  | { outcome: EMcpOauthBeginOutcome.Unsupported; reason: string }

export const BEGIN_FAILED_REASON = 'The sign-in could not start.'

const localStateOf = (key: string): string => `card:${key}`

export const beginCardSignIn = async (args: {
  key: string
  begin: () => Promise<CardBeginAnswer>
  open: (url: string) => unknown
  states?: CardStates
  returns?: ReturnStore
}): Promise<void> => {
  const states = args.states ?? cardStates
  const returns = args.returns ?? browserReturns

  const settle = (outcome: ReturnOutcome): void => {
    const state = localStateOf(args.key)
    returns.remember({ state, outcome })
    states.remember({ key: args.key, state })
  }

  const answer = await args.begin().catch(() => undefined)
  if (answer === undefined)
    return settle({ result: EReturnResult.Failed, reason: BEGIN_FAILED_REASON })
  if (answer.outcome === EMcpOauthBeginOutcome.Connected)
    return settle({ result: EReturnResult.Connected })
  if (answer.outcome === EMcpOauthBeginOutcome.Unsupported)
    return settle({ result: EReturnResult.Failed, reason: answer.reason })

  const state = stateOfStartLink(answer.authorizationUrl)
  if (state !== undefined) states.remember({ key: args.key, state })
  await args.open(answer.authorizationUrl)
}

export const cardOutcomeOf = (args: {
  key: string
  durable: ReturnOutcome | undefined
  states?: CardStates
  returns?: ReturnStore
}): ReturnOutcome | undefined => {
  const states = args.states ?? cardStates
  const returns = args.returns ?? browserReturns
  return returnOutcomeOf({ durable: args.durable, local: returns.read(states.stateOf(args.key)) })
}

export const subscribeCard = (listener: () => void): (() => void) => {
  const stopStates = cardStates.subscribe(listener)
  const stopReturns = browserReturns.subscribe(listener)
  return () => {
    stopStates()
    stopReturns()
  }
}
