import type { MediaPart, Message } from '@dltech/atlas-core'

export type MediaSource = {
  urlsFor(hashes: readonly string[]): Promise<ReadonlyMap<string, string>>
  bytesFor(hashes: readonly string[]): Promise<ReadonlyMap<string, string>>
  missingOf(hashes: readonly string[]): Promise<string[]>
}

const hashesIn = (parts: readonly { type: string }[]): string[] =>
  parts.filter((part): part is MediaPart => part.type === 'media').map((part) => part.media.hash)

const hashesOfMessage = (message: Message): string[] => {
  if (message.role === 'assistant') return []
  if (message.role === 'user') return hashesIn(message.content)
  return message.content.flatMap((result) =>
    result.output.type === 'content' ? hashesIn(result.output.value) : [],
  )
}

export const mediaHashesOf = (messages: readonly Message[]): string[] => [
  ...new Set(messages.flatMap(hashesOfMessage)),
]
