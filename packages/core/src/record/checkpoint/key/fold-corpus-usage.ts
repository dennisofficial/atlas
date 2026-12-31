import type { RecordEventBody } from '../../event'
import { CORE_SAMPLES } from './core-samples'

const PRICED_READING = {
  inputTokens: 1200,
  outputTokens: 300,
  cacheReadTokens: 700,
  cacheWriteTokens: 100,
  contextWindow: 200_000,
  providerId: 'fold-provider',
  modelId: 'fold-model',
  costUsd: 0.25,
  breakdown: [{ label: 'Conversation', tokens: 1500 }],
}

const UNPRICED_READING = {
  inputTokens: 40,
  outputTokens: 10,
  providerId: 'fold-provider',
  modelId: 'fold-model',
}

export const ASSISTANT_READ: RecordEventBody = {
  type: 'assistant-said',
  parts: [{ type: 'text', text: 'on it' }],
  usage: PRICED_READING,
}

export const TOOL_READ: RecordEventBody = {
  ...CORE_SAMPLES['tool-called'],
  usage: UNPRICED_READING,
}
