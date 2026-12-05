import { describe, expect, it } from 'bun:test'
import { FencedError } from '@dltech/atlas-host'
import { ELogSeverity, ErrorReporter, type LogEntry, LogPort } from '@dltech/atlas-observability'

import { CRASH_EXIT_CODE, EProcessCrashSource, reportProcessCrashes } from '../process-crash'

class RecordingLog extends LogPort {
  readonly entries: LogEntry[] = []

  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

class RecordingErrors extends ErrorReporter {
  readonly reports: { error: Error; properties: Record<string, string | number | boolean> }[] = []

  report(args: { error: Error; properties: Record<string, string | number | boolean> }): void {
    this.reports.push(args)
  }
}

type Listener = (reason: unknown) => void

const harness = (args: { flush?: () => Promise<void> } = {}) => {
  const listeners = new Map<string, Listener>()
  const order: string[] = []
  const errors = new RecordingErrors()
  const log = new RecordingLog()
  let exited: (code: number) => void = () => undefined
  const exit = new Promise<number>((resolve) => {
    exited = resolve
  })
  reportProcessCrashes({
    process: {
      on: (event, listener) => {
        listeners.set(event, listener)
      },
    },
    errors,
    log,
    flush:
      args.flush ??
      (async () => {
        order.push('flush')
      }),
    exit: (code) => {
      order.push(`exit ${code}`)
      exited(code)
    },
  })
  const emit = (event: string, reason: unknown): void => listeners.get(event)?.(reason)
  return { emit, errors, log, order, exit }
}

describe('reportProcessCrashes', () => {
  it('reports an unhandled rejection, flushes, then exits non-zero', async () => {
    const { emit, errors, log, order, exit } = harness()
    const error = new Error('session s1 closed its daemon link')

    emit('unhandledRejection', error)

    expect(await exit).toBe(CRASH_EXIT_CODE)
    expect(order).toEqual(['flush', `exit ${CRASH_EXIT_CODE}`])
    expect(errors.reports).toEqual([
      { error, properties: { source: EProcessCrashSource.UnhandledRejection } },
    ])
    expect(log.entries[0]?.severity).toBe(ELogSeverity.Error)
    expect(log.entries[0]?.source).toBe(EProcessCrashSource.UnhandledRejection)
    expect(log.entries[0]?.error).toBe('session s1 closed its daemon link')
  })

  it('keeps running when the unhandled rejection is a fenced session', async () => {
    const { emit, errors, log, order } = harness()
    const error = new FencedError('session s1 closed its daemon link')

    emit('unhandledRejection', error)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(order).toEqual([])
    expect(errors.reports).toEqual([
      { error, properties: { source: EProcessCrashSource.UnhandledRejection, fenced: true } },
    ])
    expect(log.entries[0]?.severity).toBe(ELogSeverity.Warn)
  })

  it('reports an uncaught exception under its own source', async () => {
    const { emit, errors, exit } = harness()

    emit('uncaughtException', new Error('thrown in a timer'))

    expect(await exit).toBe(CRASH_EXIT_CODE)
    expect(errors.reports[0]?.properties).toEqual({
      source: EProcessCrashSource.UncaughtException,
    })
  })

  it('wraps a rejection reason that is not an Error', async () => {
    const { emit, errors, exit } = harness()

    emit('unhandledRejection', 'stale-epoch')

    await exit
    expect(errors.reports[0]?.error.message).toBe('non-error thrown: stale-epoch')
  })

  it('still exits when the flush fails', async () => {
    const { emit, exit } = harness({ flush: () => Promise.reject(new Error('offline')) })

    emit('unhandledRejection', new Error('boom'))

    expect(await exit).toBe(CRASH_EXIT_CODE)
  })

  it('reports a second crash during the flush but exits once', async () => {
    let release: () => void = () => undefined
    const flushed = new Promise<void>((resolve) => {
      release = resolve
    })
    const { emit, errors, order, exit } = harness({ flush: () => flushed })

    emit('unhandledRejection', new Error('first'))
    emit('uncaughtException', new Error('second'))
    release()

    await exit
    expect(errors.reports.map((report) => report.error.message)).toEqual(['first', 'second'])
    expect(order).toEqual([`exit ${CRASH_EXIT_CODE}`])
  })
})
