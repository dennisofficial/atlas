export const GREP_TIMEOUT_MS = 120_000
export const GREP_OUTPUT_LIMIT_BYTES = 8 * 1024 * 1024

export type GrepBudget = { deadlineAt: number; remainingBytes: number }

export const grepBudgetOf = (): GrepBudget => ({
  deadlineAt: Date.now() + GREP_TIMEOUT_MS,
  remainingBytes: GREP_OUTPUT_LIMIT_BYTES,
})

export async function readBounded(args: {
  stream: ReadableStream<Uint8Array>
  budget: GrepBudget
  stop: () => void
}): Promise<string> {
  const reader = args.stream.getReader()
  const decoder = new TextDecoder()
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      const room = args.budget.remainingBytes
      if (room < 0) continue
      const bytes = value.subarray(0, room)
      text += decoder.decode(bytes, { stream: true })
      args.budget.remainingBytes -= value.length
      if (args.budget.remainingBytes < 0) args.stop()
    }
    return text + decoder.decode()
  } finally {
    reader.releaseLock()
  }
}
