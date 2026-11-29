import { modelsResponseSchema, type ModelsResponse } from '@dltech/atlas-wire/web'

export const MODELS_CACHE_KEY = 'atlas:models-response'
const MODELS_CACHE_VERSION = 1

export function readModelsCache(): ModelsResponse | undefined {
  try {
    const raw = window.localStorage.getItem(MODELS_CACHE_KEY)
    if (raw === null) return undefined
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return undefined
    if (!('v' in parsed) || parsed.v !== MODELS_CACHE_VERSION) return undefined
    if (!('response' in parsed)) return undefined
    const response = modelsResponseSchema.safeParse(parsed.response)
    return response.success ? response.data : undefined
  } catch {
    return undefined
  }
}

export function writeModelsCache(response: ModelsResponse): void {
  try {
    window.localStorage.setItem(
      MODELS_CACHE_KEY,
      JSON.stringify({ v: MODELS_CACHE_VERSION, response }),
    )
  } catch {}
}
