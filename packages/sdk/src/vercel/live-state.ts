import type { UIMessageChunk } from 'ai'

import {
  dataOfSteps,
  emptyStepTracker,
  stepsOfData,
  type StepTracker,
  type StepTrackerData,
} from './step-tracker'

export type LiveState = {
  messageId: string | undefined
  block: { id: string; kind: 'text' | 'reasoning' } | undefined
  count: number
  streamed: Map<'text' | 'reasoning', string[]>
  calls: Set<string>
  /** The calls the current AI SDK message opened, so an output it did not open re-emits its input. */
  opened: Set<string>
  known: Map<string, { name: string; input: unknown }>
  finish: Set<string>
  pending: UIMessageChunk[]
  failure: string | undefined
  errored: boolean
  steps: StepTracker
}

/** `LiveState` as plain JSON, so a projector can be put in a store and restored from it. */
export type LiveStateData = {
  messageId: string | undefined
  block: { id: string; kind: 'text' | 'reasoning' } | undefined
  count: number
  streamed: Array<['text' | 'reasoning', string[]]>
  calls: string[]
  opened?: string[] | undefined
  known: Array<[string, { name: string; input: unknown }]>
  finish: string[]
  pending: UIMessageChunk[]
  failure: string | undefined
  errored: boolean
  steps?: StepTrackerData | undefined
}

const plainOf = (state: LiveState): LiveStateData => ({
  messageId: state.messageId,
  block: state.block,
  count: state.count,
  streamed: [...state.streamed.entries()],
  calls: [...state.calls],
  opened: [...state.opened],
  known: [...state.known.entries()],
  finish: [...state.finish],
  pending: state.pending,
  failure: state.failure,
  errored: state.errored,
  steps: dataOfSteps(state.steps),
})

const stateOf = (data: LiveStateData): LiveState => ({
  messageId: data.messageId,
  block: data.block,
  count: data.count,
  streamed: new Map(data.streamed),
  calls: new Set(data.calls),
  opened: new Set(data.opened ?? data.calls),
  known: new Map(data.known),
  finish: new Set(data.finish),
  pending: data.pending,
  failure: data.failure,
  errored: data.errored,
  steps: stepsOfData(data.steps),
})

export const dataOfState = (state: LiveState): LiveStateData => structuredClone(plainOf(state))

export const stateOfData = (data: LiveStateData): LiveState => stateOf(structuredClone(data))

export const emptyState = (): LiveState => ({
  messageId: undefined,
  block: undefined,
  count: 0,
  streamed: new Map(),
  calls: new Set(),
  opened: new Set(),
  known: new Map(),
  finish: new Set(),
  pending: [],
  failure: undefined,
  errored: false,
  steps: emptyStepTracker(),
})

export const startBlock = (state: LiveState, kind: 'text' | 'reasoning'): string[] => {
  const blocks = state.streamed.get(kind) ?? []
  blocks.push('')
  state.streamed.set(kind, blocks)
  return blocks
}

export const appendBlock = (state: LiveState, kind: 'text' | 'reasoning', text: string): void => {
  const blocks = state.streamed.get(kind) ?? []
  if (blocks.length === 0) blocks.push('')
  const last = blocks.length - 1
  blocks[last] = (blocks[last] ?? '') + text
}

/**
 * Take a stored block off the streamed list when the live deltas already drew all of it or a
 * prefix. The longest prefix wins, so a blank or abandoned block before it never hides the block
 * that did stream the text.
 */
export const takeStreamed = (
  state: LiveState,
  kind: 'text' | 'reasoning',
  text: string,
): string | undefined => {
  const blocks = state.streamed.get(kind) ?? []
  let best = -1
  for (const [index, block] of blocks.entries()) {
    if (!text.startsWith(block)) continue
    if (best === -1 || block.length > (blocks[best] ?? '').length) best = index
  }
  if (best === -1) return undefined
  const [taken = ''] = blocks.splice(best, 1)
  return text.slice(taken.length)
}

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
  const pending = state.pending.splice(0)
  if (state.messageId === messageId) return pending
  const chunks = closeBlock(state)
  state.messageId = messageId
  state.streamed = new Map()
  state.opened = new Set()
  return [...chunks, { type: 'start', messageId }, ...pending]
}

export const openBlock = (state: LiveState, kind: 'text' | 'reasoning'): UIMessageChunk[] => {
  if (state.block?.kind === kind) return []
  const chunks = closeBlock(state)
  state.count += 1
  const id = `live-${state.count}`
  state.block = { id, kind }
  startBlock(state, kind)
  return [...chunks, kind === 'text' ? { type: 'text-start', id } : { type: 'reasoning-start', id }]
}
