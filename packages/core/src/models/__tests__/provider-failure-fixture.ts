import { classifyProviderFailure, type ProviderFailureEvidence } from '../provider-failure'

export const classify = (evidence: Partial<ProviderFailureEvidence>) =>
  classifyProviderFailure({ evidence: { message: 'boom', ...evidence } })

export const MEDIA_DOWNLOAD_TIMEOUT =
  'Unable to download content from the provided URL before the timeout. Check that the URL is publicly accessible and responds promptly, or upload the file and provide a file_id instead.'

export const MONTHLY_SPEND_TEXT =
  "This request would exceed your account's monthly spend limit. Please try again later."

export const anthropicMonthly = (overrides: Partial<ProviderFailureEvidence> = {}) =>
  classify({
    providerId: 'anthropic',
    statusCode: 429,
    providerType: 'rate_limit_error',
    providerMessage: MONTHLY_SPEND_TEXT,
    authorizationDelivered: true,
    ...overrides,
  })

export const GATEWAY_CONTEXT_OVERFLOW = [
  'AI_APICallError: litellm.ContextWindowExceededError: litellm.BadRequestError: litellm._pre_call_checks: Context Window exceeded for given call. No models have context window large enough for this call.',
  'Model=azure/gpt-4o-mini, Max Input Tokens=128000, Got=179356',
  "LiteLLM: model group 'gpt-4o-mini' failed with the error above and no fallback was found.",
].join('\n')
