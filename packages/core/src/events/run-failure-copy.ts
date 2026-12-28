import { providerLabelOf } from '../credentials/providers'
import { connectProviderAdvice } from '../models/choice/unavailable-copy'
import { isPassingMediaDownloadFailure } from '../models/provider-failure-profiles'
import { ERunFailureKind, remediesOf, type ERunRemedy, type RunFailure } from './run-failure'

export type RunFailureCopy = {
  title: string
  detail: string
  remedies: readonly ERunRemedy[]
}

export { providerLabelOf }

const FALLBACK_PROVIDER = 'the provider'
const FALLBACK_ACCOUNT = 'this account'

type Words = { title: string; detail: string }

function wordsOf(args: {
  failure: RunFailure
  provider: string
  subject: string
  account: string
}): Words {
  const { failure, provider, subject, account } = args
  switch (failure.kind) {
    case ERunFailureKind.Auth:
      return {
        title: `${subject} rejected the API key`,
        detail: `${subject} rejected the API key for ${account}. Update it in Settings → Providers, then retry.`,
      }
    case ERunFailureKind.Quota:
      return failure.resetAt === undefined
        ? {
            title: `${account === FALLBACK_ACCOUNT ? subject : account} is out of credits`,
            detail: `${subject} reports no remaining credits or quota for ${account}. Top up in Settings → Providers or switch model, then retry.`,
          }
        : {
            title: `${account === FALLBACK_ACCOUNT ? subject : account} reached its usage limit`,
            detail: `${subject} reports that ${account} has used up its plan's usage. It resets later; use another account or switch model to continue now, or retry after the reset.`,
          }
    case ERunFailureKind.MissingCredential:
      return {
        title: `${provider} isn't connected`,
        detail: `${failure.message} ${connectProviderAdvice(provider)}`,
      }
    case ERunFailureKind.Delivery:
      return {
        title: `Atlas couldn't send ${provider} a credential`,
        detail: `The request to ${provider} went out without a usable credential for ${account}, so the provider could not authenticate it. This does not mean the stored key is invalid. Check Settings → Providers (or /auth), then retry.`,
      }
    case ERunFailureKind.ModelDenied:
      return {
        title: `${subject} won't serve this model`,
        detail: `${subject} denied access to this model for ${account}; the key itself may still be fine. Switch model or check the account's access, then retry.`,
      }
    case ERunFailureKind.RateLimited:
      return {
        title: `${subject} rate limited the run`,
        detail: `${subject} is rate limiting requests for ${account}. Wait a moment and retry, or switch model.`,
      }
    case ERunFailureKind.Network:
      if (isPassingMediaDownloadFailure(failure.message)) {
        return {
          title: 'Attachment download failed',
          detail: `${subject} could not download an attachment. Retry the run or switch models.`,
        }
      }
      return {
        title: `Couldn't reach ${provider}`,
        detail: `The connection to ${provider} dropped before the run finished. Check your network, then retry.`,
      }
    case ERunFailureKind.Stalled:
      return {
        title: 'The run stalled',
        detail: `${failure.message} Retry the run; if it repeats, report it.`,
      }
    case ERunFailureKind.Overloaded:
      return {
        title: `${subject} is overloaded`,
        detail: `${subject} is overloaded right now. Retry in a moment or switch model.`,
      }
    case ERunFailureKind.ContextOverflow:
      return {
        title: 'The conversation is too long',
        detail:
          "This conversation no longer fits the model's context window. `/rotate` writes a handoff and starts a new context, which gets the session going again; compacting the older turns or switching to a model with a larger window also works.",
      }
    case ERunFailureKind.RequestTooLarge:
      return {
        title: 'The request was too large',
        detail: `${subject} rejected the request for its size, not for its length in tokens: a large attachment or one very long tool result is the usual cause. Remove it, or compact and retry.`,
      }
    case ERunFailureKind.ExchangeFault:
      return {
        title: 'Atlas built an invalid prompt',
        detail: `Atlas refused to send a prompt it could not make consistent: ${failure.message} Retry the run; if it repeats, report it.`,
      }
    case ERunFailureKind.LoopGuard:
      return {
        title: 'The run was stopped for looping',
        detail:
          'The agent kept repeating the same calls with the same results even after its context was rewound. Retry with a clearer instruction.',
      }
    case ERunFailureKind.ToolSettlement:
      return {
        title: 'A tool call never settled',
        detail: `A tool call was left without a result, so the run could not continue: ${failure.message} Retry the run; if it repeats, report it.`,
      }
    case ERunFailureKind.FinishFault:
      return {
        title: `${subject} ended the reply early`,
        detail: `${subject} ended the reply with an error, a safety filter or an empty answer: ${failure.message} Retry, rephrase the request, or switch model.`,
      }
    case ERunFailureKind.AgentFailed: {
      const { agent } = failure
      const name = agent === undefined ? 'A sub-agent' : `The ${agent.agentType} sub-agent`
      const task = agent === undefined || agent.intent === '' ? '' : ` (${agent.intent})`
      return {
        title: agent === undefined ? 'A sub-agent failed' : `${agent.agentType} failed`,
        detail: `${name}${task} failed: ${failure.message} Open it to see why.`,
      }
    }
    case ERunFailureKind.Lost:
      return {
        title: 'A run could not be continued',
        detail: `${failure.message} Its work up to that point is intact, so resume it to continue.`,
      }
    case ERunFailureKind.Crashed:
      return {
        title: 'The run crashed',
        detail: `Atlas hit an unexpected error and stopped the run: ${failure.message} Retry; if it repeats, report it.`,
      }
    case ERunFailureKind.Other:
      return { title: 'The run failed', detail: failure.message }
  }
}

export function runFailureCopy(args: {
  failure: RunFailure
  providerLabel?: string | undefined
  accountLabel?: string | undefined
}): RunFailureCopy {
  const { failure } = args
  const provider = args.providerLabel ?? providerLabelOf(failure.providerId) ?? FALLBACK_PROVIDER
  const account = args.accountLabel ?? FALLBACK_ACCOUNT
  const subject = provider === FALLBACK_PROVIDER ? 'The provider' : provider
  return {
    ...wordsOf({ failure, provider, subject, account }),
    remedies: remediesOf(failure.kind),
  }
}
