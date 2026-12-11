import { APICallError, getErrorMessage } from '@ai-sdk/provider'

import { causeChainOf } from '@dltech/atlas-agent'
import {
  latestAssistantLayoutOf,
  withoutLatestReasoning,
  type ModelStepResult,
  type ProviderPrompt,
} from '@dltech/atlas-core'
import type { LogPort } from '@dltech/atlas-observability'

const BAD_REQUEST = 400

const REJECTED_THINKING =
  /`thinking` or `redacted_thinking` blocks in the latest assistant message cannot be modified|Invalid `signature` in `thinking` block/

export function isRejectedThinking(error: unknown): boolean {
  return causeChainOf(error).some(
    (link) =>
      APICallError.isInstance(link) &&
      link.statusCode === BAD_REQUEST &&
      REJECTED_THINKING.test(link.message),
  )
}

export async function rerunWithoutLatestThinking({
  error,
  prompt,
  run,
  log,
}: {
  error: unknown
  prompt: ProviderPrompt
  run: (prompt: ProviderPrompt) => Promise<ModelStepResult>
  log: LogPort | undefined
}): Promise<ModelStepResult> {
  const messages = withoutLatestReasoning(prompt.messages)
  if (messages === undefined) throw error

  const data = {
    modelId: prompt.provider.modelId,
    layout: latestAssistantLayoutOf(prompt.messages),
  }
  try {
    const result = await run({ ...prompt, messages })
    log?.warn({
      source: 'model',
      message: 'resent the latest assistant message without its rejected thinking blocks',
      data: { ...data, recovered: true },
    })
    return result
  } catch (retryError) {
    log?.warn({
      source: 'model',
      message: 'the provider refused the latest assistant message without its thinking blocks too',
      data: { ...data, recovered: false, retryError: getErrorMessage(retryError) },
    })
    throw error
  }
}
