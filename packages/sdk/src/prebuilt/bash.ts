import { spawn } from 'node:child_process'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { runInConnection } from '../sandbox/run-command'
import type { SandboxHandle } from '../sandbox/types'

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

/**
 * Run shell commands with `bash -lc`, in `cwd` or through a sandbox connection, honouring the AI
 * SDK abort signal.
 */
export const bashTool = (options: {
  cwd?: string | undefined
  timeoutMs?: number | undefined
  env?: Record<string, string | undefined> | undefined
  sandbox?: SandboxHandle | undefined
}): ToolSet => {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const env: Record<string, string> = Object.fromEntries(
    Object.entries(options.env ?? {}).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  )
  const executeInSandbox = async (
    command: string,
    signal: AbortSignal | undefined,
  ): Promise<string> => {
    if (options.sandbox === undefined) throw new Error('no sandbox')
    const connection = await options.sandbox.connection()
    options.sandbox.touch()
    try {
      const root = await options.sandbox.root()
      return modelTextOf(
        await runInConnection({
          connection,
          command,
          workingDirectory: root,
          timeoutMs,
          env,
          signal,
        }),
        timeoutMs,
      )
    } finally {
      options.sandbox.touch()
    }
  }
  const bash = tool({
    description: 'Run a command with bash and return its exit code and output.',
    inputSchema: z.object({ command: z.string().describe('The command line to run.') }),
    execute: async ({ command }, { abortSignal }) => {
      if (options.sandbox !== undefined) return executeInSandbox(command, abortSignal)
      if (options.cwd === undefined) throw new Error('bashTool needs a cwd or a sandbox')
      return modelTextOf(
        await runBash({
          command,
          cwd: options.cwd,
          timeoutMs,
          env,
          signal: abortSignal,
        }),
        timeoutMs,
      )
    },
  })
  return { bash }
}

const modelTextOf = (
  result: {
    readonly exitCode: number | null
    readonly output: string
    readonly timedOut: boolean
    readonly aborted: boolean
  },
  timeoutMs: number,
): string => {
  if (result.aborted) throw new Error('command aborted')
  if (result.timedOut) throw new Error(`command timed out after ${timeoutMs}ms`)
  return result.output === ''
    ? `exit code ${result.exitCode ?? 'none'}`
    : `exit code ${result.exitCode ?? 'none'}\n${result.output}`
}
