import type { ArtifactSpec } from '@dltech/atlas-artifacts'
import { EExecOutcome } from '@dltech/atlas-protocol'

import { execCommand, type PodCtx } from './pod'

export const ARTIFACT_LOG_MAX_CHARS = 64 * 1024

export type Build = NonNullable<ArtifactSpec['build']>

export type BuildOutcome =
  | { ok: true; log: string; durationMs: number }
  | { ok: false; log: string; durationMs: number; failure: string }

type Step = { label: 'install' | 'build'; command: string }

const stepsOf = (build: Build): readonly Step[] => [
  ...(build.install === undefined ? [] : [{ label: 'install' as const, command: build.install }]),
  { label: 'build' as const, command: build.cmd },
]

const tailOf = (text: string): string =>
  text.length <= ARTIFACT_LOG_MAX_CHARS ? text : text.slice(text.length - ARTIFACT_LOG_MAX_CHARS)

const headerOf = (run: { exitCode: number | null; outcome: EExecOutcome }): string =>
  run.outcome === EExecOutcome.Exited ? `exit ${run.exitCode ?? 'none'}` : run.outcome

export const runBuild = async (args: {
  ctx: PodCtx
  folder: string
  build: Build
  signal: AbortSignal
}): Promise<BuildOutcome> => {
  const startedAt = Date.now()
  const deadline = startedAt + args.build.timeoutSec * 1000
  let log = ''

  const settle = (failure: string): BuildOutcome => ({
    ok: false,
    failure,
    log,
    durationMs: Date.now() - startedAt,
  })

  for (const step of stepsOf(args.build)) {
    if (args.signal.aborted) return settle('the turn was interrupted during the build')

    const remaining = Math.max(1, deadline - Date.now())
    const run = await execCommand({
      ctx: args.ctx,
      command: step.command,
      cwd: args.folder,
      timeoutMs: remaining,
      signal: args.signal,
      onOutput: (bytes) => {
        log = tailOf(log + new TextDecoder().decode(bytes))
      },
    })
    if (!run.ok) return settle(`${step.label} could not run: ${run.reason}`)

    log = tailOf(log + `\n==> ${step.label} (${headerOf(run.value)})\n`)
    if (run.value.outcome === EExecOutcome.TimedOut) {
      return settle(`${step.label} timed out after ${args.build.timeoutSec}s`)
    }
    if (run.value.outcome !== EExecOutcome.Exited) {
      return settle(`${step.label} ended as ${run.value.outcome}`)
    }
    if (args.signal.aborted) return settle('the turn was interrupted during the build')
    if (run.value.exitCode !== 0) {
      return settle(`${step.label} failed with exit code ${run.value.exitCode ?? 'none'}`)
    }
  }

  return { ok: true, log, durationMs: Date.now() - startedAt }
}
