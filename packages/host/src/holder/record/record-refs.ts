import {
  inputMessageOfRow,
  isSeqRef,
  toLoopEvent,
  type HostState,
  type RecordEvent,
} from '@dltech/atlas-core'

import { itemAtSeq } from './seq-index'

export const refSeqsOf = (state: HostState): number[] => {
  const seqs = new Set<number>()
  for (const call of state.loop.state.pending) if (isSeqRef(call.input)) seqs.add(call.seq)
  if (state.loop.assistantRef !== undefined) seqs.add(state.loop.assistantRef)
  for (const entry of state.pending.pending) {
    if (entry.textRef !== undefined) seqs.add(entry.textRef)
  }
  for (const prompt of [...state.turn.prompts, ...state.turn.rotationPrompts]) {
    if (isSeqRef(prompt)) seqs.add(prompt.ref)
  }
  const lastOperatorPrompt = state.turn.lastOperatorPrompt
  if (lastOperatorPrompt !== undefined && isSeqRef(lastOperatorPrompt)) {
    seqs.add(lastOperatorPrompt.ref)
  }
  for (const reply of [state.turn.lastReply, state.turn.lastReplyBeforePrompt]) {
    if (reply !== undefined && isSeqRef(reply)) seqs.add(reply.ref)
  }
  return [...seqs]
}

export const patchRefs = (args: {
  state: HostState
  eventAt: ReadonlyMap<number, RecordEvent>
}): HostState => {
  const { state, eventAt } = args
  const pending = state.loop.state.pending.map((call) => {
    const source = eventAt.get(call.seq)
    return isSeqRef(call.input) && source?.type === 'tool-called'
      ? { ...call, input: source.input }
      : call
  })
  const assistant = eventAt.get(state.loop.assistantRef ?? -1)
  const resolvedAssistant = assistant?.type === 'assistant-said' ? assistant : undefined
  const resolvePrompts = (prompts: HostState['turn']['prompts']) =>
    prompts.map((prompt) => {
      if (!isSeqRef(prompt)) return prompt
      const event = eventAt.get(prompt.ref)
      const loop = event && toLoopEvent({ event })
      return loop?.type === 'user-said' ? loop : prompt
    })
  const resolveCarried = (prompts: HostState['turn']['rotationPrompts']) =>
    prompts.map((prompt) => {
      if (!isSeqRef(prompt)) return prompt
      const event = eventAt.get(prompt.ref)
      const loop = event && toLoopEvent({ event })
      return loop?.type === 'user-said' || loop?.type === 'assistant-said' ? loop : prompt
    })
  const lastOperatorPrompt = state.turn.lastOperatorPrompt
  const resolvedLastOperator =
    lastOperatorPrompt === undefined ? undefined : resolvePrompts([lastOperatorPrompt])[0]
  const lastReply =
    state.turn.lastReply === undefined ? undefined : resolveCarried([state.turn.lastReply])[0]
  const lastReplyBeforePrompt =
    state.turn.lastReplyBeforePrompt === undefined
      ? undefined
      : resolveCarried([state.turn.lastReplyBeforePrompt])[0]
  return {
    ...state,
    turn: {
      ...state.turn,
      prompts: resolvePrompts(state.turn.prompts),
      rotationPrompts: resolveCarried(state.turn.rotationPrompts),
      lastOperatorPrompt: resolvedLastOperator,
      lastReply,
      lastReplyBeforePrompt,
    },
    loop: {
      ...state.loop,
      state: {
        ...state.loop.state,
        pending,
        lastAssistant: resolvedAssistant ?? state.loop.state.lastAssistant,
      },
      assistantRef: resolvedAssistant === undefined ? state.loop.assistantRef : undefined,
    },
    pending: {
      pending: state.pending.pending.map((entry) => {
        const source = entry.textRef === undefined ? undefined : eventAt.get(entry.textRef)
        if (source?.type !== 'input-posted') return entry
        return { ...entry, textRef: undefined, message: inputMessageOfRow(source) ?? entry.message }
      }),
    },
  }
}

export const resolveStateRefs = async (args: {
  state: HostState
  window: readonly RecordEvent[]
  load(seq: number): Promise<RecordEvent | undefined>
  resolved(event: RecordEvent): RecordEvent
}): Promise<HostState> => {
  const eventAt = new Map<number, RecordEvent>()
  for (const seq of refSeqsOf(args.state)) {
    const event = itemAtSeq({ items: args.window, seq }) ?? (await args.load(seq))
    if (event !== undefined) eventAt.set(seq, args.resolved(event))
  }
  return eventAt.size === 0 ? args.state : patchRefs({ state: args.state, eventAt })
}

export class FactValues {
  private readonly known = new Map<number, unknown>()

  async valueOf(args: {
    value: unknown
    load(seq: number): Promise<RecordEvent | undefined>
  }): Promise<unknown> {
    const { value } = args
    if (!isSeqRef(value)) return value
    if (this.known.has(value.ref)) return this.known.get(value.ref)
    const event = await args.load(value.ref)
    const fact = event?.type === 'fact-recorded' ? event.value : undefined
    this.known.set(value.ref, fact)
    return fact
  }
}
