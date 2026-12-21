import type { UIMessageChunk } from 'ai'

/** Where the chunk stream's current AI SDK message began: a 0-based chunk position. */
export type MessageIdentity = {
  readonly resumeFrom: number
  readonly messageId: string
  readonly hasChunks: boolean
}

export const startOfStream = (): MessageIdentity => ({
  resumeFrom: 0,
  messageId: '',
  hasChunks: false,
})

export const advanceMessageIdentity = (args: {
  identity: MessageIdentity
  chunk: UIMessageChunk
  position: number
}): MessageIdentity => {
  const { identity, chunk, position } = args
  if (chunk.type !== 'start') return { ...identity, hasChunks: true }
  if (chunk.messageId === undefined || chunk.messageId === identity.messageId)
    return { ...identity, hasChunks: true }
  if (!identity.hasChunks) return { ...identity, messageId: chunk.messageId, hasChunks: true }
  return { resumeFrom: position, messageId: chunk.messageId, hasChunks: true }
}
