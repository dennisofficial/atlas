import { ANTHROPIC_PROVIDER_ID } from '../assembly/annotators/provider-ids'
import type { Assembled, AssembledMessage } from '../assembly/assembled'
import type { Message } from '../message/message'
import type { ProviderOptions } from '../provider'

const CACHE_CONTROL_KEY = 'cacheControl'

type OptionsHolder = { providerOptions?: ProviderOptions | undefined }

const isEmpty = (record: object): boolean => Object.keys(record).length === 0

function withoutCacheControl(options: ProviderOptions): ProviderOptions | undefined {
  const anthropic = options[ANTHROPIC_PROVIDER_ID]
  if (anthropic === undefined || !(CACHE_CONTROL_KEY in anthropic)) return options
  const keptAnthropic = Object.fromEntries(
    Object.entries(anthropic).filter(([key]) => key !== CACHE_CONTROL_KEY),
  )
  const kept = Object.fromEntries(
    Object.entries(options).filter(([provider]) => provider !== ANTHROPIC_PROVIDER_ID),
  )
  const stripped = isEmpty(keptAnthropic)
    ? kept
    : { ...kept, [ANTHROPIC_PROVIDER_ID]: keptAnthropic }
  return isEmpty(stripped) ? undefined : stripped
}

function uncached<T extends OptionsHolder>(holder: T): T {
  if (holder.providerOptions === undefined) return holder
  const options = withoutCacheControl(holder.providerOptions)
  if (options === holder.providerOptions) return holder
  const copy = { ...holder }
  delete copy.providerOptions
  return options === undefined ? copy : { ...copy, providerOptions: options }
}

function uncachedMessage(message: Message): Message {
  if (message.role === 'user') {
    return uncached({ ...message, content: message.content.map((part) => uncached(part)) })
  }
  if (message.role === 'tool') {
    return uncached({ ...message, content: message.content.map((part) => uncached(part)) })
  }
  return uncached({ ...message, content: message.content.map((part) => uncached(part)) })
}

const uncachedEntry = (entry: AssembledMessage): AssembledMessage => ({
  ...entry,
  message: uncachedMessage(entry.message),
})

export function withoutCacheBreakpoints(assembled: Assembled): Assembled {
  const stripped: Assembled = {
    ...assembled,
    system: assembled.system.map((block) => uncached(block)),
    messages: assembled.messages.map(uncachedEntry),
  }
  if (assembled.requestOptions === undefined) return stripped
  const requestOptions = withoutCacheControl(assembled.requestOptions)
  if (requestOptions !== undefined) return { ...stripped, requestOptions }
  delete stripped.requestOptions
  return stripped
}
