import { Inject, Injectable, Logger } from '@nestjs/common'
import { ControlPlane, type ControlSessionRow } from '@dltech/atlas-control'
import { holdActive, sandboxStatusIsStale, sandboxStatusReadDue } from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'
import { recordSandboxRunCloseForInstance, recordSandboxRunReopenForInstance } from '../../../agent'
import { BackgroundWork } from '../../../_core/ports/background-work'
import { Agent37InstanceStatus } from './agent37-instance-status'

const READ_ENTRY_TTL_MS = 60_000

@Injectable()
export class Agent37StatusRefreshService {
  private readonly logger = new Logger(Agent37StatusRefreshService.name)
  private readonly lastReadAt = new Map<string, number>()

  constructor(
    @Inject(ControlPlane) private readonly plane: ControlPlane,
    @Inject(Agent37InstanceStatus) private readonly instances: Agent37InstanceStatus,
    @Inject(BackgroundWork) private readonly background: BackgroundWork,
  ) {}

  refreshIfStale(args: { session: ControlSessionRow }): void {
    const now = Date.now()
    this.evictReads(now)
    this.keepAlive(this.evaluate({ session: args.session, now }))
  }

  refreshSessionIfStale(args: { sessionId: string }): void {
    const now = Date.now()
    this.evictReads(now)
    this.keepAlive(this.evaluateSession({ sessionId: args.sessionId, now }))
  }

  wakeRequested(args: { session: ControlSessionRow }): void {
    const now = Date.now()
    this.evictReads(now)
    this.read({ session: args.session, now })
  }

  private keepAlive(work: Promise<void>): void {
    const guarded = work.catch((failure: unknown) => {
      this.logger.warn(`refreshing a sandbox status failed: ${String(failure)}`)
    })
    this.background.keepAlive(guarded)
  }

  private async evaluateSession(args: { sessionId: string; now: number }): Promise<void> {
    const session = await this.plane.readSession({ sessionId: args.sessionId })
    if (session === undefined) return
    await this.evaluate({ session, now: args.now })
  }

  private async evaluate(args: { session: ControlSessionRow; now: number }): Promise<void> {
    const stale = sandboxStatusIsStale({
      sandboxStatus: args.session.sandboxStatus,
      sandboxStatusAt: args.session.sandboxStatusAt,
      wakeRequested: await this.wakeRequestedOf({
        sessionId: args.session.sessionId,
        now: args.now,
      }),
      now: args.now,
    })
    if (stale) this.read({ session: args.session, now: Date.now() })
  }

  private async wakeRequestedOf(args: { sessionId: string; now: number }): Promise<boolean> {
    const { lease, live } = await this.plane.currentLease({ sessionId: args.sessionId })
    if (lease.wantsHolder) return true
    if (live) return true
    return holdActive({ holdUntil: lease.holdUntil, now: args.now })
  }

  private evictReads(now: number): void {
    for (const [sessionId, at] of this.lastReadAt)
      if (now - at > READ_ENTRY_TTL_MS) this.lastReadAt.delete(sessionId)
  }

  private read(args: { session: ControlSessionRow; now: number }): void {
    const instanceId = args.session.sandboxInstanceId
    if (instanceId === null) return
    const lastReadAt = this.lastReadAt.get(args.session.sessionId)
    if (!sandboxStatusReadDue({ lastReadAt, now: args.now })) return
    this.lastReadAt.set(args.session.sessionId, args.now)
    this.evictReads(args.now)
    this.keepAlive(
      this.apply({
        instanceId,
        storedStatus: args.session.sandboxStatus,
        storedReason: args.session.sandboxStatusReason,
      }),
    )
  }

  private async apply(args: {
    instanceId: string
    storedStatus: string | null
    storedReason: string | null
  }): Promise<void> {
    const observedAt = new Date().toISOString()
    const observed = await this.instances.read({ instanceId: args.instanceId })
    if (observed === undefined) return
    if (observed.status === args.storedStatus && (observed.reason ?? null) === args.storedReason)
      return
    const applied = await this.plane.setSandboxStatus({
      sandboxInstanceId: args.instanceId,
      status: observed.status,
      ...(observed.reason === undefined ? {} : { reason: observed.reason }),
      at: observedAt,
    })
    if (!applied) return
    const at = Date.parse(observedAt)
    if (observed.status === ESandboxStatus.Sleeping || observed.status === ESandboxStatus.Stopped) {
      await recordSandboxRunCloseForInstance({ sandboxInstanceId: args.instanceId, at })
      return
    }
    if (observed.status === ESandboxStatus.Running)
      await recordSandboxRunReopenForInstance({ sandboxInstanceId: args.instanceId, at })
  }
}
