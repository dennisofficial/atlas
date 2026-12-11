import { spawn } from 'node:child_process'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

const DEFAULT_TIMEOUT_MS = 120_000
const OUTPUT_CAP_BYTES = 30_000

const tail = (text: string): string =>
  text.length <= OUTPUT_CAP_BYTES ? text : text.slice(text.length - OUTPUT_CAP_BYTES)

const killGroup = (pid: number | undefined): void => {
  if (pid === undefined) return
  try {
    process.kill(-pid, 'SIGKILL')
  } catch {}
}

type RunResult = { exitCode: number | null; output: string; timedOut: boolean; aborted: boolean }

const runBash = (args: {
  command: string
  cwd: string
  timeoutMs: number
  env: Record<string, string | undefined>
  signal?: AbortSignal | undefined
}): Promise<RunResult> =>
  new Promise<RunResult>((resolvePromise, reject) => {
    const child = spawn('bash', ['-lc', args.command], {
      cwd: args.cwd,
      env: { ...process.env, ...args.env },
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let stdout = ''
    let stderr = ''
    let timedOut = false
    let aborted = false

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = tail(stdout + chunk.toString())
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = tail(stderr + chunk.toString())
    })

    const stop = (): void => killGroup(child.pid)
    const timer = setTimeout(() => {
      timedOut = true
      stop()
    }, args.timeoutMs)
    const onAbort = (): void => {
      aborted = true
      stop()
    }
    args.signal?.addEventListener('abort', onAbort, { once: true })

    child.on('error', (error) => {
      clearTimeout(timer)
      args.signal?.removeEventListener('abort', onAbort)
      reject(error)
    })

    child.on('close', (exitCode) => {
      clearTimeout(timer)
      args.signal?.removeEventListener('abort', onAbort)
      const output = [stdout, stderr].filter((part) => part !== '').join('\n')
      resolvePromise({ exitCode, output: tail(output), timedOut, aborted })
    })
  })

/** Run shell commands with `bash -lc` in one directory, honouring the AI SDK abort signal. */
export const bashTool = ({
  cwd,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  env = {},
}: {
  cwd: string
  timeoutMs?: number | undefined
  env?: Record<string, string | undefined> | undefined
}): ToolSet => {
  const bash = tool({
    description: 'Run a command with bash and return its exit code and output.',
    inputSchema: z.object({ command: z.string().describe('The command line to run.') }),
    execute: async ({ command }, { abortSignal }) => {
      const result = await runBash({
        command,
        cwd,
        timeoutMs,
        env,
        signal: abortSignal,
      })
      if (result.aborted) throw new Error('command aborted')
      if (result.timedOut) throw new Error(`command timed out after ${timeoutMs}ms`)
      const modelText =
        result.output === ''
          ? `exit code ${result.exitCode ?? 'none'}`
          : `exit code ${result.exitCode ?? 'none'}\n${result.output}`
      return modelText
    },
  })
  return { bash }
}
