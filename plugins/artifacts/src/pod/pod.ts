import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { CallInterruptedError } from '@dltech/atlas-core'
import {
  ECallFailure,
  ECallStatus,
  type CallOp,
  type DigestFileResult,
  type DirectoryEntry,
  type EExecOutcome,
  type OkCallResult,
  type PutFileResult,
  type StatResult,
} from '@dltech/atlas-protocol'

export type DaemonCall<T> = { ok: true; value: T } | { ok: false; reason: string }

export type PodCtx = Pick<PluginPodContext, 'call'>

const WRONG_ANSWER = 'the daemon answered a different operation than the one asked'

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const callDaemon = async (args: {
  ctx: PodCtx
  op: CallOp
  signal?: AbortSignal | undefined
  onOutput?: ((bytes: Uint8Array) => void) | undefined
}): Promise<DaemonCall<OkCallResult>> => {
  const result = await args.ctx.call(args.op, {
    ...(args.signal === undefined ? {} : { signal: args.signal }),
    ...(args.onOutput === undefined ? {} : { onOutput: args.onOutput }),
  })
  if (result.status !== ECallStatus.Ok) {
    if (result.error.code === ECallFailure.Interrupted) {
      throw new CallInterruptedError({
        message: result.error.message,
        modelMessage: result.error.message,
      })
    }
    return { ok: false, reason: result.error.message }
  }
  return { ok: true, value: result }
}

export type ExecDone = {
  exitCode: number | null
  outcome: EExecOutcome
  outputBytes: number
}

export const execCommand = async (args: {
  ctx: PodCtx
  command: string
  cwd: string
  timeoutMs?: number | undefined
  signal?: AbortSignal | undefined
  onOutput?: ((bytes: Uint8Array) => void) | undefined
}): Promise<DaemonCall<ExecDone>> => {
  const answer = await callDaemon({
    ctx: args.ctx,
    signal: args.signal,
    onOutput: args.onOutput,
    op: {
      op: 'exec',
      argv: ['/bin/sh', '-c', args.command],
      cwd: args.cwd,
      ...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
    },
  })
  if (!answer.ok) return answer
  if (answer.value.op !== 'exec') return { ok: false, reason: WRONG_ANSWER }
  return { ok: true, value: answer.value.value }
}

export const runText = async (args: {
  ctx: PodCtx
  command: string
  cwd: string
  timeoutMs?: number | undefined
  signal?: AbortSignal | undefined
}): Promise<DaemonCall<ExecDone & { output: string }>> => {
  const chunks: Uint8Array[] = []
  const run = await execCommand({
    ctx: args.ctx,
    command: args.command,
    cwd: args.cwd,
    ...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
    ...(args.signal === undefined ? {} : { signal: args.signal }),
    onOutput: (bytes) => chunks.push(bytes),
  })
  if (!run.ok) return run
  return { ok: true, value: { ...run.value, output: Buffer.concat(chunks).toString('utf8') } }
}

export const statOf = async (args: {
  ctx: PodCtx
  path: string
  signal?: AbortSignal | undefined
}): Promise<DaemonCall<StatResult>> => {
  const answer = await callDaemon({
    ctx: args.ctx,
    signal: args.signal,
    op: { op: 'stat', path: args.path },
  })
  if (!answer.ok) return answer
  if (answer.value.op !== 'stat') return { ok: false, reason: WRONG_ANSWER }
  return { ok: true, value: answer.value.value }
}

export const listOf = async (args: {
  ctx: PodCtx
  path: string
  signal?: AbortSignal | undefined
}): Promise<DaemonCall<readonly DirectoryEntry[]>> => {
  const answer = await callDaemon({
    ctx: args.ctx,
    signal: args.signal,
    op: { op: 'readDirectory', path: args.path },
  })
  if (!answer.ok) return answer
  if (answer.value.op !== 'readDirectory') return { ok: false, reason: WRONG_ANSWER }
  return { ok: true, value: answer.value.value }
}

export const mkdirP = async (args: {
  ctx: PodCtx
  path: string
  signal?: AbortSignal | undefined
}): Promise<DaemonCall<null>> => {
  const answer = await callDaemon({
    ctx: args.ctx,
    signal: args.signal,
    op: { op: 'mkdir', path: args.path },
  })
  if (!answer.ok) return answer
  if (answer.value.op !== 'mkdir') return { ok: false, reason: WRONG_ANSWER }
  return { ok: true, value: null }
}

export const removePath = async (args: {
  ctx: PodCtx
  path: string
  signal?: AbortSignal | undefined
}): Promise<DaemonCall<null>> => {
  const answer = await callDaemon({
    ctx: args.ctx,
    signal: args.signal,
    op: { op: 'remove', path: args.path },
  })
  if (!answer.ok) return answer
  if (answer.value.op !== 'remove') return { ok: false, reason: WRONG_ANSWER }
  return { ok: true, value: null }
}

export const readTextOf = async (args: {
  ctx: PodCtx
  path: string
  signal?: AbortSignal | undefined
}): Promise<DaemonCall<string>> => {
  const answer = await callDaemon({
    ctx: args.ctx,
    signal: args.signal,
    op: { op: 'readFile', path: args.path },
  })
  if (!answer.ok) return answer
  if (answer.value.op !== 'readFile') return { ok: false, reason: WRONG_ANSWER }
  return { ok: true, value: answer.value.value }
}

export const writeTextOf = async (args: {
  ctx: PodCtx
  path: string
  content: string
  signal?: AbortSignal | undefined
}): Promise<DaemonCall<null>> => {
  const answer = await callDaemon({
    ctx: args.ctx,
    signal: args.signal,
    op: { op: 'writeFile', path: args.path, content: args.content },
  })
  if (!answer.ok) return answer
  if (answer.value.op !== 'writeFile') return { ok: false, reason: WRONG_ANSWER }
  return { ok: true, value: null }
}

export const digestOf = async (args: {
  ctx: PodCtx
  path: string
  signal?: AbortSignal | undefined
}): Promise<DaemonCall<DigestFileResult>> => {
  const answer = await callDaemon({
    ctx: args.ctx,
    signal: args.signal,
    op: { op: 'digestFile', path: args.path },
  })
  if (!answer.ok) return answer
  if (answer.value.op !== 'digestFile') return { ok: false, reason: WRONG_ANSWER }
  return { ok: true, value: answer.value.value }
}

export const putFileTo = async (args: {
  ctx: PodCtx
  path: string
  url: string
  size: number
  signal?: AbortSignal | undefined
}): Promise<DaemonCall<PutFileResult>> => {
  const answer = await callDaemon({
    ctx: args.ctx,
    signal: args.signal,
    op: { op: 'putFile', path: args.path, url: args.url, size: args.size },
  })
  if (!answer.ok) return answer
  if (answer.value.op !== 'putFile') return { ok: false, reason: WRONG_ANSWER }
  return { ok: true, value: answer.value.value }
}

export const fetchToFile = async (args: {
  ctx: PodCtx
  url: string
  path: string
  size: number
  signal?: AbortSignal | undefined
}): Promise<DaemonCall<null>> => {
  const answer = await callDaemon({
    ctx: args.ctx,
    signal: args.signal,
    op: { op: 'fetchToFile', url: args.url, path: args.path, size: args.size },
  })
  if (!answer.ok) return answer
  if (answer.value.op !== 'fetchToFile') return { ok: false, reason: WRONG_ANSWER }
  return { ok: true, value: null }
}

export const mapPool = async <T, R>(args: {
  items: readonly T[]
  concurrency: number
  run: (item: T) => Promise<R>
}): Promise<readonly R[]> => {
  const results: R[] = new Array<R>(args.items.length)
  let next = 0
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next
      next += 1
      const item = args.items[index]
      if (item === undefined) return
      results[index] = await args.run(item)
    }
  }
  await Promise.all(Array.from({ length: Math.min(args.concurrency, args.items.length) }, worker))
  return results
}
