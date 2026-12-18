import type { ThreadId } from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'

import { DaemonFileSystemPort } from '../../calls/ports/filesystem'
import type { WorkspaceGate } from '../../calls/workspace-gate'
import type { HeldSessionDeps } from '../held-session-deps'
import type { SessionRuntime } from '../ports'
import type { AppendBody } from '../record/append-drafts'
import type { SessionRecord } from '../record/record-adapter'
import { restoreContextRows } from './context-restore'
import { contextRestoreReportOf } from './context-restore-report'

export enum EContextRestoreOutcome {
  Nothing = 'nothing',
  Restored = 'restored',
  Incomplete = 'incomplete',
}

type ContextRestoreDeps = Pick<
  HeldSessionDeps,
  'plane' | 'sessionId' | 'contextMirror' | 'log' | 'ids'
>

export type ContextRestoreTarget = { record: SessionRecord; threadId: ThreadId }

export class ContextRestoreGate {
  private open = false
  private release: (() => void) | undefined
  private readonly opening: Promise<void>
  private checking: Promise<void> | undefined
  private running: Promise<EContextRestoreOutcome> | undefined
  private marker: Promise<string | undefined> | undefined
  private target: ContextRestoreTarget | undefined
  private unreported: AppendBody | undefined
  private reported = false

  constructor(
    private readonly args: {
      deps: ContextRestoreDeps
      runtime(): Pick<SessionRuntime, 'remoteCalls'> | undefined
      stopped(): boolean
    },
  ) {
    this.opening = new Promise<void>((resolve) => {
      this.release = resolve
    })
  }

  opened(): Promise<void> {
    this.checking ??= this.openWhenNothingPending()
    return this.opening
  }

  restore(): Promise<EContextRestoreOutcome> {
    this.running ??= this.restoreOnce().finally(() => {
      this.running = undefined
    })
    return this.running
  }

  async untilSettled(): Promise<void> {
    await this.running?.then(
      () => undefined,
      () => undefined,
    )
  }

  retryAtTurnStart(): void {
    if (this.open || this.running !== undefined) return
    void this.restore().catch((error: unknown) =>
      this.fail({ message: 'retrying the context folder restore', error }),
    )
  }

  afterWorkspace(args: { gate: WorkspaceGate | undefined; target: ContextRestoreTarget }): void {
    this.target = args.target
    void this.flushReport()
    const woke = args.gate?.result ?? Promise.resolve({ ok: true })
    const restoring = woke
      .then((result) => (result.ok ? this.restore() : EContextRestoreOutcome.Nothing))
      .then(
        () => undefined,
        (error: unknown) => this.fail({ message: 'restoring the context folder', error }),
      )
    args.gate?.hold(restoring)
  }

  private pendingMarker(): Promise<string | undefined> {
    this.marker ??= this.args.deps.plane
      .readContextRestorePending({ sessionId: this.args.deps.sessionId })
      .catch((error: unknown) => {
        this.marker = undefined
        throw error
      })
    return this.marker
  }

  private async openWhenNothingPending(): Promise<void> {
    if (this.args.deps.contextMirror === undefined) return this.openGate()
    const pendingAt = await this.pendingMarker().catch((error: unknown) => {
      this.fail({ message: 'reading the pending context restore', error })
      return null
    })
    if (pendingAt === undefined) this.openGate()
  }

  private async restoreOnce(): Promise<EContextRestoreOutcome> {
    const { deps } = this.args
    const context = deps.contextMirror
    const runtime = this.args.runtime()
    if (context === undefined || runtime === undefined) {
      this.openGate()
      return EContextRestoreOutcome.Nothing
    }
    const pendingAt = await this.pendingMarker()
    if (pendingAt === undefined) {
      this.openGate()
      return EContextRestoreOutcome.Nothing
    }
    const rows = await deps.plane.listContextFiles({ sessionId: deps.sessionId })
    const { missing, failures } = await restoreContextRows({
      rows,
      root: context.contextDir(deps.sessionId),
      files: new DaemonFileSystemPort({ calls: runtime.remoteCalls }),
      content: context.content,
      stopped: () => this.args.stopped(),
    })
    for (const failure of failures) {
      this.fail({ message: `restoring ${failure.path}`, error: failure.error })
    }
    for (const path of missing) {
      this.fail({ message: `restoring ${path}`, error: new Error('its stored object is gone') })
    }
    const stopped = this.args.stopped()
    if (!stopped) {
      this.report({ missing, failed: failures.map((failure) => failure.path) })
    }
    if (failures.length > 0) return EContextRestoreOutcome.Incomplete
    const consumed = await deps.plane.consumeContextRestorePending({
      sessionId: deps.sessionId,
      pendingAt,
    })
    if (!consumed) {
      this.marker = undefined
      return EContextRestoreOutcome.Incomplete
    }
    this.marker = Promise.resolve(undefined)
    this.openGate()
    return EContextRestoreOutcome.Restored
  }

  private report(args: { missing: readonly string[]; failed: readonly string[] }): void {
    if (this.reported) return
    const body = contextRestoreReportOf(args)
    if (body === undefined) return
    this.reported = true
    this.unreported = body
    void this.flushReport()
  }

  private async flushReport(): Promise<void> {
    const body = this.unreported
    const target = this.target
    if (body === undefined || target === undefined) return
    this.unreported = undefined
    await target.record
      .append({
        threadId: target.threadId,
        runId: this.args.deps.ids.nextRunId(),
        drafts: [body],
      })
      .catch((error: unknown) => this.fail({ message: 'reporting the context restore', error }))
  }

  private openGate(): void {
    if (this.open) return
    this.open = true
    this.release?.()
  }

  private fail(args: { message: string; error: unknown }): void {
    this.args.deps.log?.error({
      source: 'holder.context-restore',
      message: `${args.message} for ${this.args.deps.sessionId} failed`,
      data: { sessionId: this.args.deps.sessionId },
      ...logFieldsOf({ error: args.error }),
    })
  }
}
