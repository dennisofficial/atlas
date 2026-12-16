import type { Chunk, ProviderIdentity } from '@dltech/atlas-core'
import { StreamStallError } from '@dltech/atlas-agent'

import { INFERENCE_PROVIDER_ID } from './provider-ids'

const KIMI_FIRST_OUTPUT_MS = 5 * 60_000

export const firstOutputDeadline = (provider: ProviderIdentity) => {
  if (provider.id !== INFERENCE_PROVIDER_ID) return undefined
  if (provider.modelId !== 'kimi-k3-fast' && provider.modelId !== 'moonshotai/kimi-k3-fast')
    return undefined

  const deadline = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let answered = false
  const clear = () => {
    answered = true
    clearTimeout(timer)
  }
  const handleChunk = (chunk: Chunk) => {
    if (answered) return
    if (
      chunk.type === 'text-start' ||
      chunk.type === 'text-delta' ||
      chunk.type === 'tool-input-start' ||
      chunk.type === 'tool-call'
    ) {
      clear()
      return
    }
    if (
      timer !== undefined ||
      (chunk.type !== 'reasoning-start' && chunk.type !== 'reasoning-delta')
    )
      return
    timer = setTimeout(() => {
      deadline.abort(
        new StreamStallError('the model kept reasoning without returning text or a tool call'),
      )
    }, KIMI_FIRST_OUTPUT_MS)
  }
  return { signal: deadline.signal, handleChunk, clear }
}
