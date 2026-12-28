import { canonicalJson } from '../canonical'
import type { HostState } from './host-state'
import { INLINE_FACT_BYTES, INLINE_VALUE_BYTES } from './plan'
import { isSeqRef, seqRefOf } from './types'

const sizeOf = (value: unknown): number =>
  value === undefined ? 0 : new TextEncoder().encode(canonicalJson(value)).byteLength

const spilledValue = (args: { value: unknown; seq: number; limit: number }): unknown => {
  if (isSeqRef(args.value)) return args.value
  return sizeOf(args.value) > args.limit ? seqRefOf(args.seq) : args.value
}

const spillLoop = (loop: HostState['loop']): HostState['loop'] => {
  const pending = loop.state.pending.map((call) => ({
    ...call,
    input: spilledValue({ value: call.input, seq: call.seq, limit: INLINE_VALUE_BYTES }),
  }))
  const assistant = loop.state.lastAssistant
  const spillsAssistant =
    assistant !== undefined &&
    loop.assistantRef === undefined &&
    sizeOf(assistant.parts) > INLINE_VALUE_BYTES
  return {
    ...loop,
    state: {
      ...loop.state,
      pending,
      lastAssistant: spillsAssistant ? { ...assistant, parts: [] } : assistant,
    },
    assistantRef: spillsAssistant ? assistant.seq : loop.assistantRef,
  }
}

const spillPending = (pending: HostState['pending']): HostState['pending'] => ({
  pending: pending.pending.map((entry) =>
    entry.message !== undefined &&
    entry.textRef === undefined &&
    sizeOf(entry.message.text) > INLINE_VALUE_BYTES
      ? { ...entry, message: { ...entry.message, text: '' }, textRef: entry.seq }
      : entry,
  ),
})

const spillBook = (book: HostState['book']): HostState['book'] => ({
  ...book,
  facts: book.facts.map((fact) => ({
    ...fact,
    value: spilledValue({ value: fact.value, seq: fact.seq, limit: INLINE_FACT_BYTES }),
  })),
  firstFacts: new Map(
    [...book.firstFacts].map(([key, first]) => [
      key,
      {
        ...first,
        value: spilledValue({ value: first.value, seq: first.seq, limit: INLINE_FACT_BYTES }),
      },
    ]),
  ),
})

const spillPrompts = (prompts: HostState['turn']['prompts']) =>
  prompts.map((prompt) =>
    isSeqRef(prompt) || sizeOf(prompt) <= INLINE_VALUE_BYTES ? prompt : seqRefOf(prompt.seq),
  )

const spillCarried = (prompts: HostState['turn']['rotationPrompts']) =>
  prompts.map((prompt) =>
    isSeqRef(prompt) || sizeOf(prompt) <= INLINE_VALUE_BYTES ? prompt : seqRefOf(prompt.seq),
  )

export const spillHostState = (state: HostState): HostState => ({
  ...state,
  turn: {
    ...state.turn,
    prompts: spillPrompts(state.turn.prompts),
    rotationPrompts: spillCarried(state.turn.rotationPrompts),
    lastOperatorPrompt:
      state.turn.lastOperatorPrompt === undefined
        ? undefined
        : spillPrompts([state.turn.lastOperatorPrompt])[0],
    lastReply:
      state.turn.lastReply === undefined ? undefined : spillCarried([state.turn.lastReply])[0],
    lastReplyBeforePrompt:
      state.turn.lastReplyBeforePrompt === undefined
        ? undefined
        : spillCarried([state.turn.lastReplyBeforePrompt])[0],
  },
  loop: spillLoop(state.loop),
  pending: spillPending(state.pending),
  book: spillBook(state.book),
})
