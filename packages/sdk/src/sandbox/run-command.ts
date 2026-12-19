import type { SandboxConnection } from './types'

const OUTPUT_CAP_BYTES = 30_000

const tail = (text: string): string =>
  text.length <= OUTPUT_CAP_BYTES ? text : text.slice(text.length - OUTPUT_CAP_BYTES)

const collect = async (
  stream: ReadableStream<Uint8Array>,
  onText: (text: string) => void,
): Promise<void> => {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  for (;;) {
    const next = await reader.read()
    if (next.done) break
    onText(decoder.decode(next.value, { stream: true }))
  }
  const rest = decoder.decode()
  if (rest !== '') onText(rest)
}

export type CommandResult = {
  readonly exitCode: number | null
  readonly output: string
  readonly timedOut: boolean
  readonly aborted: boolean
}

/** Run one command over a connection, with the same timeout and abort behaviour as `bashTool`. */
export const runInConnection = async (args: {
  readonly connection: SandboxConnection
  readonly command: string
  readonly workingDirectory: string
  readonly timeoutMs: number
  readonly env: Readonly<Record<string, string>> | undefined
  readonly signal?: AbortSignal | undefined
}): Promise<CommandResult> => {
  const process = await args.connection.spawn({
    command: args.command,
    workingDirectory: args.workingDirectory,
    env: args.env ?? {},
    signal: args.signal,
  })
  let stdout = ''
  let stderr = ''
  let timedOut = false
  let aborted = false
  const timer = setTimeout(() => {
    timedOut = true
    void process.kill()
  }, args.timeoutMs)
  const onAbort = (): void => {
    aborted = true
    void process.kill()
  }
  args.signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const [, , done] = await Promise.all([
      collect(process.stdout, (text) => {
        stdout = tail(stdout + text)
      }),
      collect(process.stderr, (text) => {
        stderr = tail(stderr + text)
      }),
      process.wait(),
    ])
    const output = [stdout, stderr].filter((part) => part !== '').join('\n')
    return { exitCode: done.exitCode, output: tail(output), timedOut, aborted }
  } finally {
    clearTimeout(timer)
    args.signal?.removeEventListener('abort', onAbort)
  }
}
