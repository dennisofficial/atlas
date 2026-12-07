import type { TextStreamPart, ToolSet } from 'ai'

import type { ModelUsage } from '@dltech/atlas-core'

const MESSAGE_START_KIND = 'anthropic.message_start'

const countOf = (value: unknown): number => (typeof value === 'number' ? value : 0)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * Anthropic reports the prompt usage in `message_start`
 * (https://docs.anthropic.com/en/docs/build-with-claude/streaming#event-types), and
 * `@ai-sdk/anthropic` 4.x forwards it as the custom part `anthropic.message_start`. A stream that
 * fails before `finish` reports no other usage.
 */
export const startedUsageOf = (part: TextStreamPart<ToolSet>): ModelUsage | undefined => {
  if (part.type !== 'custom' || part.kind !== MESSAGE_START_KIND) return undefined
  const usage = part.providerMetadata?.anthropic?.usage
  if (!isRecord(usage)) return undefined
  const cacheReadTokens = countOf(usage.cache_read_input_tokens)
  const cacheWriteTokens = countOf(usage.cache_creation_input_tokens)
  return {
    inputTokens: countOf(usage.input_tokens) + cacheReadTokens + cacheWriteTokens,
    outputTokens: countOf(usage.output_tokens),
    cacheReadTokens,
    cacheWriteTokens,
  }
}
