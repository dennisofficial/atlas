import type {
  Assembled,
  AssembledMessage,
  ProviderIdentity,
  ProviderPrompt,
} from '@dltech/atlas-core'

import { OPENAI_PROVIDER_ID } from './provider-ids'

// Starting with GPT-6.2, instructions follow the input, outside the implicit cache breakpoint.
// https://developers.openai.com/api/docs/guides/prompt-caching#how-prefix-matching-works
const LATE_INSTRUCTIONS = /^gpt-6\.[2-9](?=$|[.-])/

const liveReminderOf = (entry: AssembledMessage | undefined): string | undefined => {
  if (!entry?.liveReminder || !entry.volatile || entry.message.role !== 'user') return undefined
  const { content } = entry.message
  const part = content[0]
  return content.length === 1 && part?.type === 'text' ? part.text : undefined
}

const withLateInstructions = (assembled: Assembled): Assembled => {
  const reminders: string[] = []
  let end = assembled.messages.length
  while (end > 0) {
    const text = liveReminderOf(assembled.messages[end - 1])
    if (text === undefined) break
    reminders.unshift(text)
    end -= 1
  }
  if (end === 0 || reminders.length === 0) return assembled

  const openai = assembled.requestOptions?.openai
  if (typeof openai?.instructions === 'string') reminders.unshift(openai.instructions)
  return {
    ...assembled,
    messages: assembled.messages.slice(0, end),
    requestOptions: {
      ...assembled.requestOptions,
      openai: { ...openai, instructions: reminders.join('\n\n') },
    },
  }
}

export const toProviderPrompt = (args: {
  assembled: Assembled
  provider: ProviderIdentity
}): ProviderPrompt => {
  const { provider } = args
  const assembled =
    provider.id === OPENAI_PROVIDER_ID && LATE_INSTRUCTIONS.test(provider.modelId)
      ? withLateInstructions(args.assembled)
      : args.assembled
  return {
    instructions: assembled.system,
    messages: assembled.messages.map((entry) => entry.message),
    provider,
    ...(assembled.requestOptions === undefined ? {} : { requestOptions: assembled.requestOptions }),
  }
}
