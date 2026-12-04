import { type ErrorReporter, type LogPort, logFieldsOf } from '@dltech/atlas-observability'

export enum EProcessCrashSource {
  UncaughtException = 'process.uncaught-exception',
  UnhandledRejection = 'process.unhandled-rejection',
}

export const CRASH_EXIT_CODE = 1

export type CrashEvents = {
  on(
    event: 'uncaughtException' | 'unhandledRejection',
    listener: (reason: unknown) => void,
  ): unknown
}

const errorOf = (reason: unknown): Error =>
  reason instanceof Error ? reason : new Error(`non-error thrown: ${String(reason)}`)

export const reportProcessCrashes = (args: {
  process: CrashEvents
  errors: ErrorReporter
  log: LogPort
  flush: () => Promise<void>
  exit: (code: number) => void
}): void => {
  let crashing = false
  const handleCrash = (source: EProcessCrashSource, reason: unknown): void => {
    const error = errorOf(reason)
    args.log.error({ source, message: 'the api process crashed', ...logFieldsOf({ error }) })
    args.errors.report({ error, properties: { source } })
    if (crashing) return
    crashing = true
    void args
      .flush()
      .catch(() => undefined)
      .finally(() => args.exit(CRASH_EXIT_CODE))
  }
  args.process.on('uncaughtException', (reason) =>
    handleCrash(EProcessCrashSource.UncaughtException, reason),
  )
  args.process.on('unhandledRejection', (reason) =>
    handleCrash(EProcessCrashSource.UnhandledRejection, reason),
  )
}
