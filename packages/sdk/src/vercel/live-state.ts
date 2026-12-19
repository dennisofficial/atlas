import type { UIMessageChunk } from 'ai'

export type LiveState = {
  messageId: string | undefined
  block: { id: string; kind: 'text' | 'reasoning' } | undefined
  count: number
  streamed: Map<'text' | 'reasoning', string>
  calls: Set<string>
  known: Map<string, { name: string; input: unknown }>
}

export const emptyState = (): LiveState => ({
  messageId: undefined,
  block: undefined,
  count: 0,
  streamed: new Map(),
  calls: new Set(),
  known: new Map(),
})

export const closeBlock = (state: LiveState): UIMessageChunk[] => {
  const block = state.block
  if (block === undefined) return []
  state.block = undefined
  return [
    block.kind === 'text'
      ? { type: 'text-end', id: block.id }
      : { type: 'reasoning-end', id: block.id },
  ]
}

export const closeMessage = (state: LiveState): UIMessageChunk[] => {
  const chunks = closeBlock(state)
  if (state.messageId === undefined) return chunks
  state.messageId = undefined
  return [...chunks, { type: 'finish' }]
}

export const startMessage = (state: LiveState, messageId: string): UIMessageChunk[] => {
  if (state.messageId === messageId) return []
  const chunks = closeBlock(state)
  state.messageId = messageId
  state.streamed = new Map()
  return [...chunks, { type: 'start', messageId }]
}

export const openBlock = (state: LiveState, kind: 'text' | 'reasoning'): UIMessageChunk[] => {
  if (state.block?.kind === kind) return []
  const chunks = closeBlock(state)
  state.count += 1
  const id = `live-${state.count}`
  state.block = { id, kind }
  return [...chunks, kind === 'text' ? { type: 'text-start', id } : { type: 'reasoning-start', id }]
}
