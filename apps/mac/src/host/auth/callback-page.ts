import { EReturnResult } from '@dltech/atlas-core'
import { loopbackPageOf } from '@dltech/atlas-client/loopback'

import { ECallbackOutcome } from './auth-service'

const COPY = {
  connected: 'Signed in to Atlas',
  failed: () => 'Sign-in could not be completed. Return to Atlas and try again.',
}

const page = (args: { result: EReturnResult; status: number }): Response =>
  new Response(loopbackPageOf({ copy: COPY, outcome: { result: args.result } }), {
    status: args.status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  })

export const callbackResponse = (outcome: ECallbackOutcome): Response =>
  outcome === ECallbackOutcome.SignedIn
    ? page({ result: EReturnResult.Connected, status: 200 })
    : page({ result: EReturnResult.Failed, status: 400 })
