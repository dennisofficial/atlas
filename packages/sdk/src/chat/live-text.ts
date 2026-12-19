import type { Redact } from '../redact'
import { textStreamOf } from '../redact-stream'
import type { Agent } from '../types'

export type LiveText = {
  /** Redacted text deltas as the model writes them. Ends at `turn-end`. */
  stream: AsyncIterable<string>
  /** Whether any text reached the stream. */
  streamed(): boolean
  /** Stop listening and end the stream. */
  stop(): void
}

type TextQueue = {
  push(text: string): void
  end(error?: unknown): void
  stream: AsyncIterable<string>
}

const textQueue = (): TextQueue => {
  const chunks: string[] = []
  let waiter: (() => void) | undefined
  let ended = false
  let failure: unknown
  const wake = (): void => {
    const resume = waiter
    waiter = undefined
    resume?.()
  }
  const push = (text: string): void => {
    if (ended || text === '') return
    chunks.push(text)
    wake()
  }
  const end = (error?: unknown): void => {
    if (ended) return
    ended = true
    failure = error
    wake()
  }
  const run = async function* (): AsyncGenerator<string> {
    for (;;) {
      const next = chunks.shift()
      if (next !== undefined) {
        yield next
        continue
      }
      if (failure !== undefined) throw failure
      if (ended) return
      await new Promise<void>((resolve) => {
        waiter = resolve
      })
    }
  }
  return { push, end, stream: run() }
}

/** The agent's text as it streams, one step separated from the next by a paragraph break. */
export const liveText = (args: { agent: Pick<Agent, 'on'>; redact: Redact }): LiveText => {
  const queue = textQueue()
  const stream = textStreamOf(args.redact)
  let wroteText = false
  let streamed = false
  let stepBreak = false
  let blockId = 'text'
  const pushText = (text: string): void => {
    if (text === '') return
    if (stepBreak) queue.push('\n\n')
    stepBreak = false
    wroteText = true
    streamed = true
    queue.push(text)
  }
  const offChunk = args.agent.on('chunk', (event) => {
    const chunk = event.chunk
    if (chunk.type === 'text-start') {
      blockId = chunk.id
      return
    }
    if (chunk.type === 'text-delta') {
      pushText(stream.push({ key: blockId, kind: 'text', text: chunk.text }))
      return
    }
    if (chunk.type === 'text-end') pushText(stream.flush(blockId))
  })
  const offStep = args.agent.on('step-end', () => {
    pushText(stream.flush(blockId))
    stepBreak = wroteText
  })
  const offTurn = args.agent.on('turn-end', () => {
    pushText(stream.flush(blockId))
    queue.end()
  })
  const stop = (): void => {
    offChunk()
    offStep()
    offTurn()
    queue.end()
  }
  return { stream: queue.stream, streamed: () => streamed, stop }
}
