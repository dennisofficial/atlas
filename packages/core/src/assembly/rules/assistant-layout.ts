import type { AssistantPart } from '../../events/body'
import type { ToolCallPart } from '../../message/parts'

export type AssistantContent = (AssistantPart | ToolCallPart)[]

export type KeptPartCounts = readonly number[]

export const keptPartCountsOf = ({
  parts,
  keeps,
}: {
  parts: readonly AssistantPart[]
  keeps: (part: AssistantPart) => boolean
}): KeptPartCounts => {
  const counts = [0]
  for (const part of parts) counts.push((counts.at(-1) ?? 0) + (keeps(part) ? 1 : 0))
  return counts
}

const insertionIndex = ({
  content,
  partsBefore,
}: {
  content: AssistantContent
  partsBefore: number
}): number => {
  let seen = 0
  for (const [index, part] of content.entries()) {
    if (part.type === 'tool-call') continue
    if (seen === partsBefore) return index
    seen += 1
  }
  return content.length
}

export function placeToolCall({
  content,
  call,
  precedingParts,
  keptCounts,
}: {
  content: AssistantContent
  call: ToolCallPart
  precedingParts: number | undefined
  keptCounts: KeptPartCounts | undefined
}): void {
  if (precedingParts === undefined || keptCounts === undefined) {
    content.push(call)
    return
  }
  const partsBefore = keptCounts[precedingParts] ?? keptCounts.at(-1) ?? 0
  content.splice(insertionIndex({ content, partsBefore }), 0, call)
}
