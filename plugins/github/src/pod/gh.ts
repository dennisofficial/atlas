import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { ECallStatus, EExecOutcome } from '@dltech/atlas-protocol'

export type GhRun = { ok: true; text: string } | { ok: false; reason: string }

type CommandArgs = {
  ctx: Pick<PluginPodContext, 'call'>
  argv: readonly string[]
  cwd?: string | undefined
  signal?: AbortSignal | undefined
  env?: Readonly<Record<string, string>> | undefined
  timeoutMs?: number | undefined
}

const runCommand = async (args: CommandArgs & { program: string }): Promise<GhRun> => {
  const chunks: Uint8Array[] = []
  const result = await args.ctx.call(
    {
      op: 'exec',
      argv: [...args.argv],
      ...(args.cwd === undefined ? {} : { cwd: args.cwd }),
      ...(args.env === undefined ? {} : { env: { ...args.env } }),
      ...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
    },
    {
      ...(args.signal === undefined ? {} : { signal: args.signal }),
      onOutput: (bytes) => {
        chunks.push(bytes)
      },
    },
  )
  const text = new TextDecoder().decode(Buffer.concat(chunks)).trim()
  if (result.status !== ECallStatus.Ok) return { ok: false, reason: result.error.message }
  if (result.op === 'exec' && result.value.outcome === EExecOutcome.TimedOut) {
    return { ok: false, reason: `${args.program} did not finish in time. ${text}`.trim() }
  }
  if (result.op !== 'exec' || result.value.exitCode !== 0) {
    return {
      ok: false,
      reason: text.length > 0 ? text : `${args.program} exited with an error`,
    }
  }
  return { ok: true, text }
}

export const runGh = (args: CommandArgs): Promise<GhRun> =>
  runCommand({ ...args, program: 'gh', argv: ['gh', ...args.argv] })

export const runGit = (args: CommandArgs): Promise<GhRun> =>
  runCommand({ ...args, program: 'git', argv: ['git', ...args.argv] })

export const runClock = (args: Omit<CommandArgs, 'argv'>): Promise<GhRun> =>
  runCommand({ ...args, program: 'date', argv: ['date', '+%s'] })
