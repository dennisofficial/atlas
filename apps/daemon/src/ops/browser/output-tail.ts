const TAIL_CHARS = 2_000
const SETTLE_MS = 200

export type OutputTail = {
  text: () => string
  settled: () => Promise<unknown>
  discard: () => Promise<void>
}

export const tailOf = (stream: ReadableStream<Uint8Array>): OutputTail => {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let tail = ''
  const pump = async (): Promise<void> => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      tail = (tail + decoder.decode(value, { stream: true })).slice(-TAIL_CHARS)
    }
  }
  const ended = pump().catch(() => undefined)
  return {
    text: () => tail,
    settled: () => Promise.race([ended, Bun.sleep(SETTLE_MS)]),
    discard: () => reader.cancel().catch(() => undefined),
  }
}
