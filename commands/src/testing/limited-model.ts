import { ScriptedModel, type ModelRequest } from '@dltech/atlas-agent/testing'
import { EFinishReason, type Assembled, type ModelPort } from '@dltech/atlas-core'

export type { ModelRequest }

export const DENSE_CHARS_PER_TOKEN = 1.9

export const overflowMessageOf = (args: { got: number; max: number }): string =>
  [
    'AI_APICallError: litellm.ContextWindowExceededError: litellm.BadRequestError: litellm._pre_call_checks: Context Window exceeded for given call. No models have context window large enough for this call.',
    `Model=azure/gpt-4o-mini, Max Input Tokens=${args.max}, Got=${args.got}`,
    "LiteLLM: model group 'gpt-4o-mini' failed with the error above and no fallback was found.",
  ].join('\n')

const textsOf = (assembled: Assembled): string[] => {
  const system = assembled.system.map((block) => block.text)
  const messages = assembled.messages.flatMap(({ message }) =>
    message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
  )
  return [...system, ...messages]
}

export const requestCharsOf = (request: ModelRequest): number =>
  textsOf(request.assembled).join('\n').length

export class LimitedModel implements ModelPort {
  readonly identity = { id: 'limited', modelId: 'limited-1' }
  readonly requests: ModelRequest[] = []

  constructor(
    private readonly answer: string,
    private readonly limitTokens: number,
  ) {}

  traits(): { contextWindow: number } {
    return { contextWindow: this.limitTokens }
  }

  step: ModelPort['step'] = async ({ assembled, tools, call }) => {
    const request: ModelRequest = { assembled, tools, ...(call === undefined ? {} : { call }) }
    this.requests.push(request)
    const got = Math.ceil(requestCharsOf(request) / DENSE_CHARS_PER_TOKEN)
    if (got > this.limitTokens) {
      throw new Error(overflowMessageOf({ got, max: this.limitTokens }))
    }
    return {
      parts: [{ type: 'text', text: this.answer }],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
    }
  }
}

export { ScriptedModel }
