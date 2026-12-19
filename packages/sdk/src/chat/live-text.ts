import type { Redact } from '../redact'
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
  let wroteText = false
  let streamed = false
  let stepBreak = false
  const render = (text: string): string => {
    const redacted = args.redact(text, { kind: 'text' })
    return typeof redacted === 'string' ? redacted : text
  }
  const offChunk = args.agent.on('chunk', (event) => {
    if (event.chunk.type !== 'text-delta') return
    const text = render(event.chunk.text)
    if (stepBreak) queue.push('\n\n')
    stepBreak = false
    wroteText = true
    if (text !== '') streamed = true
    queue.push(text)
  })
  const offStep = args.agent.on('step-end', () => {
    stepBreak = wroteText
  })
  const offTurn = args.agent.on('turn-end', () => queue.end())
  const stop = (): void => {
    offChunk()
    offStep()
    offTurn()
    queue.end()
  }
  return { stream: queue.stream, streamed: () => streamed, stop }
}
