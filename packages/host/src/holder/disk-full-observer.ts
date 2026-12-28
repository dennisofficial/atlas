import { podGuestDiskFullOf, podGuestDiskGrowthOf, type PodSample } from '@dltech/atlas-core'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'
import { metricsSampleEventSchema } from '@dltech/atlas-protocol'

import { newKey, type EventFrame, type RemoteCalls } from '../calls/remote-calls'
import type { HeldSessionDeps } from './held-session-deps'
import type { PodDiskGrowPort } from './pod-disk-grow'
import type { HostTimers } from './ports'

export const DISK_GROW_THROTTLE_MS = 600_000

export type DiskFullObserverArgs = {
  remoteCalls: Pick<RemoteCalls, 'onEvent' | 'invoke' | 'ack' | 'onReady'>
  grow: PodDiskGrowPort
  podSessionId: string
  timers: HostTimers
  log?: LogPort | undefined
}

export class DiskFullObserver {
  private readonly requestedAt = new Map<number, number>()
  private ceilingLogged = false
  private stopped = false
  private unsubscribeEvent: (() => void) | undefined
  private unsubscribeReady: (() => void) | undefined
  private subscribed = false
  private subscriptionTail: Promise<void> = Promise.resolve()
  private growTail: Promise<void> = Promise.resolve()

  constructor(private readonly args: DiskFullObserverArgs) {}

  start(): void {
    this.unsubscribeEvent = this.args.remoteCalls.onEvent((frame) => this.received(frame))
    this.unsubscribeReady = this.args.remoteCalls.onReady(() =>
      this.queueSubscription(() => this.subscribe()),
    )
    this.queueSubscription(() => this.subscribe())
  }

  stop(): void {
    this.stopped = true
    this.unsubscribeEvent?.()
    this.unsubscribeEvent = undefined
    this.unsubscribeReady?.()
    this.unsubscribeReady = undefined
    this.queueSubscription(async () => {
      if (!this.subscribed) return
      this.subscribed = false
      await this.invoke('metrics.unsubscribe')
    })
  }

  async settled(): Promise<void> {
    for (;;) {
      const current = [this.subscriptionTail, this.growTail]
      await Promise.all(current)
      if (current[0] === this.subscriptionTail && current[1] === this.growTail) return
    }
  }

  private received(frame: EventFrame): void {
    if (this.stopped) return
    const parsed = metricsSampleEventSchema.safeParse(frame.event)
    if (!parsed.success) return
    const sample = parsed.data.sample
    if (!this.isFull(sample)) return
    this.growTail = this.growTail.then(() => this.guarded(() => this.grow(sample)))
  }

  private isFull(sample: PodSample): boolean {
    if (sample.diskUsedBytes === undefined || sample.diskLimitBytes === undefined) return false
    return podGuestDiskFullOf({
      usedBytes: sample.diskUsedBytes,
      limitBytes: sample.diskLimitBytes,
      usedInodes: sample.diskUsedInodes,
      inodeLimit: sample.diskInodeLimit,
      diskFullAt: sample.diskFullAt,
      now: sample.at,
    })
  }

  private async grow(sample: PodSample): Promise<void> {
    if (this.stopped) return
    const diskGb = podGuestDiskGrowthOf({
      limitBytes: sample.diskLimitBytes ?? 0,
      maxGb: this.args.grow.maxGb,
    })
    if (diskGb === undefined) {
      this.logCeiling()
      return
    }
    if (this.throttled(diskGb)) return
    const outcome = await this.args.grow.request({
      podSessionId: this.args.podSessionId,
      diskGb,
    })
    this.args.log?.warn({
      source: 'holder.disk-full',
      message: `the pod disk is full, requested ${diskGb} GB: ${outcome}`,
    })
  }

  private throttled(diskGb: number): boolean {
    const now = this.args.timers.now()
    const last = this.requestedAt.get(diskGb)
    if (last !== undefined && now - last < DISK_GROW_THROTTLE_MS) return true
    this.requestedAt.set(diskGb, now)
    return false
  }

  private logCeiling(): void {
    if (this.ceilingLogged) return
    this.ceilingLogged = true
    this.args.log?.warn({
      source: 'holder.disk-full',
      message: 'the pod disk is full and already at the size ceiling',
    })
  }

  private async subscribe(): Promise<void> {
    if (this.stopped) return
    this.subscribed = await this.invoke('metrics.subscribe')
  }

  private async invoke(op: 'metrics.subscribe' | 'metrics.unsubscribe'): Promise<boolean> {
    const key = newKey()
    try {
      const result = await this.args.remoteCalls.invoke({ key, op: { op }, callerAcks: true })
      await this.args.remoteCalls.ack({ key })
      return result.status === 'ok' && result.op === op
    } catch (error) {
      this.args.log?.warn({
        source: 'holder.disk-full',
        message: `the pod did not ${op} for the disk samples`,
        ...logFieldsOf({ error }),
      })
      return false
    }
  }

  private queueSubscription(task: () => Promise<void>): void {
    this.subscriptionTail = this.subscriptionTail.then(() => this.guarded(task))
  }

  private async guarded(task: () => Promise<void>): Promise<void> {
    try {
      await task()
    } catch (error) {
      this.args.log?.error({
        source: 'holder.disk-full',
        message: 'requesting a pod disk resize failed',
        ...logFieldsOf({ error }),
      })
    }
  }
}

export const diskFullObserverOf = (args: {
  deps: HeldSessionDeps
  remoteCalls: DiskFullObserverArgs['remoteCalls']
}): DiskFullObserver | undefined => {
  const grow = args.deps.podDiskGrow
  if (grow === undefined) return undefined
  return new DiskFullObserver({
    remoteCalls: args.remoteCalls,
    grow,
    podSessionId: args.deps.podSessionId,
    timers: args.deps.timers,
    ...(args.deps.log === undefined ? {} : { log: args.deps.log }),
  })
}
