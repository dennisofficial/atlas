import type { ProcessPort } from '@dltech/atlas-core'

export type CommandResult = {
  readonly exitCode: number | null
  readonly output: string
  readonly timedOut: boolean
  readonly aborted: boolean
}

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

/** Run one shell command over a process port, with the timeout and abort behaviour of `bashTool`. */
export const runOnPort = async (args: {
  readonly processes: ProcessPort
  readonly command: string
  readonly cwd: string
  readonly timeoutMs: number
  readonly env: Readonly<Record<string, string>> | undefined
  readonly signal?: AbortSignal | undefined
}): Promise<CommandResult> => {
  const handle = args.processes.spawn({
    cmd: ['bash', '-lc', args.command],
    cwd: args.cwd,
    ...(args.env === undefined ? {} : { env: args.env }),
    timeoutMs: args.timeoutMs,
  })
  let stdout = ''
  let stderr = ''
  let timedOut = false
  let aborted = false
  const timer = setTimeout(() => {
    timedOut = true
    handle.terminate()
  }, args.timeoutMs)
  const onAbort = (): void => {
    aborted = true
    handle.terminate()
  }
  args.signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const [, , exitCode] = await Promise.all([
      collect(handle.stdout, (text) => {
        stdout = tail(stdout + text)
      }),
      collect(handle.stderr, (text) => {
        stderr = tail(stderr + text)
      }),
      handle.exited,
    ])
    const output = [stdout, stderr].filter((part) => part !== '').join('\n')
    return { exitCode, output: tail(output), timedOut, aborted }
  } finally {
    clearTimeout(timer)
    args.signal?.removeEventListener('abort', onAbort)
  }
}
