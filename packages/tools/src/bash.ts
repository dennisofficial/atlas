import { z } from 'zod'

import {
  EContentAccess,
  EPathForm,
  EPathPresence,
  EToolEffect,
  FileSystemPort,
  ProcessPort,
  SchemaTool,
  doesNothing,
  truncatesWatch,
  waitsBySleeping,
  waitsByWatching,
  withFallbackShellName,
  type DeclaredPathField,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'

import { startBackgroundShell } from './bash-background'
import { NEVER_SENT_REASON } from './bash-output'
import { runForeground } from './bash-foreground'
import {
  bashDescription,
  idlingRefusal,
  noOpRefusal,
  truncatedWatchRefusal,
  watchRefusal,
} from './bash-prose'
import type { ShellLauncher } from './shell-launcher'

const DEFAULT_TIMEOUT_MS = 120_000
const MAXIMUM_TIMEOUT_MS = 600_000
const BACKGROUND_AFTER_MS = 60_000

export const bashInputSchema = withFallbackShellName(
  z.strictObject({
    description: z.string().min(1),
    command: z.string().min(1),
    workdir: z.string().min(1).optional(),
    timeoutMs: z.number().int().positive().optional(),
    background: z.boolean().optional(),
    input: z.boolean().optional(),
  }),
)

const UNANSWERED = Symbol('unanswered')

const answeredWithin = async <T>(args: {
  asked: Promise<T>
  ms: number
}): Promise<T | typeof UNANSWERED> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<typeof UNANSWERED>((resolve) => {
    timer = setTimeout(() => resolve(UNANSWERED), args.ms)
  })
  try {
    return await Promise.race([args.asked, expired])
  } finally {
    clearTimeout(timer)
  }
}

const description = bashDescription({ backgroundAfterMs: BACKGROUND_AFTER_MS })

export class BashTool extends SchemaTool<typeof bashInputSchema> {
  readonly name = 'bash'
  readonly description = description
  readonly effect = EToolEffect.Destructive
  readonly inputSchema = bashInputSchema
  override readonly pathFields: readonly DeclaredPathField[] = [
    {
      field: 'workdir',
      presence: EPathPresence.Optional,
      form: EPathForm.Absolute,
      content: EContentAccess.None,
    },
  ]

  constructor(
    private readonly deps: {
      launcher: ShellLauncher
      files: FileSystemPort
      processes: ProcessPort
      shellEnv?: (() => Promise<Record<string, string>>) | undefined
      foregroundOnly?: boolean | undefined
    },
  ) {
    super()
  }

  private async shellEnvOf(): Promise<Record<string, string>> {
    return this.deps.shellEnv === undefined ? {} : this.deps.shellEnv()
  }

  protected override async run({
    input,
    signal,
    projectDirectory,
    threadId,
    idempotencyKey,
    onOutput,
  }: ToolRun<typeof bashInputSchema>): Promise<ToolOutcome> {
    if (signal.aborted)
      return { ok: false, reason: 'the operator interrupted the turn before the command started' }

    const { command, timeoutMs } = input
    const cwd = input.workdir ?? projectDirectory

    if (input.workdir !== undefined) {
      const directory = await answeredWithin({
        asked: this.deps.files.stat({ path: input.workdir }).catch(() => undefined),
        ms: BACKGROUND_AFTER_MS,
      })
      if (directory === UNANSWERED) return { ok: false, reason: NEVER_SENT_REASON }
      if (directory === undefined) {
        return {
          ok: false,
          reason: `workdir ${input.workdir} does not exist, so there is nowhere to run the command`,
        }
      }
      if (!directory.isDirectory()) {
        return { ok: false, reason: `workdir ${input.workdir} is a file, not a directory` }
      }
    }

    if (truncatesWatch({ command })) {
      return { ok: false, reason: truncatedWatchRefusal() }
    }

    const wantsInput = input.input === true
    if (input.background === true || wantsInput) {
      return startBackgroundShell({
        launcher: this.deps.launcher,
        command,
        description: input.description,
        cwd,
        env: await this.shellEnvOf(),
        timeoutMs,
        input: wantsInput,
        movedForInput: wantsInput && input.background !== true,
        signal,
      })
    }

    const timeout = Math.min(timeoutMs ?? DEFAULT_TIMEOUT_MS, MAXIMUM_TIMEOUT_MS)

    if (this.deps.foregroundOnly !== true && doesNothing({ command })) {
      return { ok: false, reason: noOpRefusal() }
    }

    if (waitsBySleeping({ command, timeoutMs: timeout })) {
      return { ok: false, reason: idlingRefusal({ command, timeoutMs: timeout }) }
    }

    if (waitsByWatching({ command })) {
      return { ok: false, reason: watchRefusal() }
    }

    const longestWaitMs =
      this.deps.foregroundOnly === true ? MAXIMUM_TIMEOUT_MS : BACKGROUND_AFTER_MS

    return runForeground({
      command,
      description: input.description,
      cwd,
      timeoutMs: Math.min(timeout, longestWaitMs),
      maximumTimeoutMs: longestWaitMs,
      processes: this.deps.processes,
      env: await this.shellEnvOf(),
      threadId,
      idempotencyKey,
      signal,
      onOutput,
      ...(this.deps.foregroundOnly === true ? { foregroundOnly: true } : {}),
    })
  }
}
