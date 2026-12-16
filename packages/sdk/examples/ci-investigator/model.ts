import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { wrapLanguageModel } from 'ai'

type ModelEnv = {
  baseURL: string
  modelId: string
  apiKey?: string | undefined
}

export const readModelEnv = (env: NodeJS.ProcessEnv): ModelEnv => {
  const baseURL = env.MODEL_BASE_URL
  const modelId = env.MODEL_ID
  if (!baseURL || !modelId) throw new Error('Set MODEL_BASE_URL (with /v1) and MODEL_ID')
  return { baseURL, modelId, apiKey: env.MODEL_API_KEY }
}

export const chatModel = (env: ModelEnv) => {
  const provider = createOpenAICompatible({
    name: 'ci-investigator',
    baseURL: env.baseURL,
    apiKey: env.apiKey,
    includeUsage: true,
  })
  return provider.chatModel(env.modelId)
}

export const traceLanes = (model: ReturnType<typeof chatModel>) =>
  wrapLanguageModel({
    model,
    middleware: {
      transformParams: async ({ params }) => {
        console.log('--- lanes the model sees ---')
        for (const message of params.prompt) {
          if (message.role !== 'user') continue
          for (const part of message.content) {
            if (part.type === 'text') console.log(part.text)
          }
        }
        console.log('--- end of request ---')
        return params
      },
    },
  })
