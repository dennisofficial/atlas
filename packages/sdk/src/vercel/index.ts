import {
  generateText,
  streamText,
  type AgentCallParameters,
  type AgentStreamParameters,
  type ModelMessage,
  type ToolSet,
} from 'ai'

import type { Agent } from '../types'
import { approvalStream } from './denial'
import { callInputOf, type VercelCallInput } from './input'
import { AtlasTurnModel } from './turn-model'
import type { AtlasTurnOutcome } from './turn'

export type AsAiSdkAgentOptions<TOOLS extends ToolSet = Record<never, never>> = {
  id?: string | undefined
  tools?: TOOLS | undefined
}

type GeneratedOf<TOOLS extends ToolSet> = Awaited<ReturnType<typeof generateText<TOOLS>>>

type StreamedOf<TOOLS extends ToolSet> = Awaited<ReturnType<typeof streamText<TOOLS>>>

export type AtlasGenerateResult<TOOLS extends ToolSet, T = unknown> = GeneratedOf<TOOLS> & {
  atlasResult: AtlasTurnOutcome<T>
}

export type AtlasStreamResult<TOOLS extends ToolSet, T = unknown> = StreamedOf<TOOLS> & {
  atlasResult: Promise<AtlasTurnOutcome<T>>
}

/** An AI SDK agent whose Atlas turn settles into a validated `atlasResult`. */
export type AtlasAiSdkAgent<TOOLS extends ToolSet = Record<never, never>, T = unknown> = {
  readonly version: 'agent-v1'
  readonly id: string | undefined
  readonly tools: TOOLS
  generate(params: AgentCallParameters<never, TOOLS>): Promise<AtlasGenerateResult<TOOLS, T>>
  stream(params: AgentStreamParameters<never, TOOLS>): Promise<AtlasStreamResult<TOOLS, T>>
}

type CallInput = {
  prompt?: string | readonly ModelMessage[] | undefined
  messages?: readonly ModelMessage[] | undefined
}

const callOf = (options: CallInput): VercelCallInput => {
  if (typeof options.prompt === 'string') return { kind: 'text', text: options.prompt }
  return callInputOf(options.prompt ?? options.messages ?? [])
}

const promptOf = (call: VercelCallInput): string => (call.kind === 'text' ? call.text : '')

const abortOf = (signal: AbortSignal | undefined): { abortSignal?: AbortSignal } =>
  signal === undefined ? {} : { abortSignal: signal }

const quiet = <T>(result: Promise<T>): Promise<T> => {
  result.catch(() => {})
  return result
}

const forwardedOf = <TOOLS extends ToolSet>(params: AgentCallParameters<never, TOOLS>) => ({
  ...(params.timeout === undefined ? {} : { timeout: params.timeout }),
  ...(params.onStart === undefined ? {} : { onStart: params.onStart }),
  ...(params.onStepStart === undefined ? {} : { onStepStart: params.onStepStart }),
  ...(params.onStepEnd === undefined ? {} : { onStepEnd: params.onStepEnd }),
  ...(params.onEnd === undefined ? {} : { onEnd: params.onEnd }),
  ...(params.onToolExecutionStart === undefined
    ? {}
    : { onToolExecutionStart: params.onToolExecutionStart }),
  ...(params.onToolExecutionEnd === undefined
    ? {}
    : { onToolExecutionEnd: params.onToolExecutionEnd }),
})

export const asAiSdkAgent = <TOOLS extends ToolSet = Record<never, never>, T = unknown>(
  agent: Agent<T>,
  options?: AsAiSdkAgentOptions<TOOLS>,
): AtlasAiSdkAgent<TOOLS, T> => {
  const id = options?.id
  const tools = options?.tools ?? ({} as TOOLS)
  const modelId = id ?? 'atlas'

  return {
    version: 'agent-v1',
    id,
    tools,
    generate: async (params: AgentCallParameters<never, TOOLS>) => {
      const call = callOf(params)
      const model = new AtlasTurnModel<T>({ agent, call, modelId, signal: params.abortSignal })
      const generated = await generateText({
        model,
        prompt: promptOf(call),
        maxRetries: 0,
        ...abortOf(params.abortSignal),
        ...forwardedOf(params),
      })
      return Object.assign(generated, { atlasResult: await model.atlasResult() })
    },
    stream: async (params: AgentStreamParameters<never, TOOLS>) => {
      const call = callOf(params)
      const model = new AtlasTurnModel<T>({ agent, call, modelId, signal: params.abortSignal })
      const streamed = await streamText({
        model,
        prompt: promptOf(call),
        maxRetries: 0,
        experimental_transform: approvalStream<TOOLS>,
        ...abortOf(params.abortSignal),
        ...forwardedOf(params),
      })
      return Object.assign(streamed, { atlasResult: quiet(model.atlasResult()) })
    },
  }
}
