import {
  generateText,
  streamText,
  type Agent as AiAgent,
  type AgentCallParameters,
  type AgentStreamParameters,
  type ModelMessage,
  type ToolSet,
} from 'ai'

import type { Agent } from '../types'
import { callInputOf, type VercelCallInput } from './input'
import { AtlasTurnModel } from './turn-model'

export type AsAiSdkAgentOptions<TOOLS extends ToolSet = Record<never, never>> = {
  id?: string | undefined
  tools?: TOOLS | undefined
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

export const asAiSdkAgent = <TOOLS extends ToolSet = Record<never, never>>(
  agent: Agent,
  options?: AsAiSdkAgentOptions<TOOLS>,
): AiAgent<never, TOOLS> => {
  const id = options?.id
  const tools = options?.tools ?? ({} as TOOLS)
  const modelId = id ?? 'atlas'

  return {
    version: 'agent-v1',
    id,
    tools,
    generate: (params: AgentCallParameters<never, TOOLS>) => {
      const call = callOf(params)
      const model = new AtlasTurnModel({ agent, call, modelId })
      return generateText({
        model,
        prompt: promptOf(call),
        maxRetries: 0,
        ...abortOf(params.abortSignal),
        ...forwardedOf(params),
      })
    },
    stream: async (params: AgentStreamParameters<never, TOOLS>) => {
      const call = callOf(params)
      const model = new AtlasTurnModel({ agent, call, modelId })
      return streamText({
        model,
        prompt: promptOf(call),
        maxRetries: 0,
        ...abortOf(params.abortSignal),
        ...forwardedOf(params),
      })
    },
  }
}
