import { Inject, Injectable, Logger, Optional, ServiceUnavailableException } from '@nestjs/common'
import { METRICS_RING_SIZE, type PodMetricsFrame } from '@dltech/atlas-protocol'
import { POD_METRICS_BUS, type PodMetricsBus } from '../../../agent'
import { DrainStateService } from '../health/drain-state.service'
import { leasedFrames, WATCH_LEASE_RENEW_EVERY_MS } from './leased-frames'
import { SessionsService } from './sessions.service'

const BUS_ABSENT = 'pod metrics are not running in this process'

export type PodMetricsWatchArgs = {
  userId: string
  sessionId: string
  signal?: AbortSignal | undefined
}

type WatchState = {
  announced: boolean
  newest: number
}

const freshFrames = (args: { frame: PodMetricsFrame; state: WatchState }): PodMetricsFrame[] => {
  const { frame, state } = args
  if (frame.type === 'unavailable') return [frame]
  if (frame.type === 'samples') {
    const samples = frame.samples.filter((sample) => sample.at > state.newest)
    if (samples.length === 0) return []
    state.newest = samples.at(-1)?.at ?? state.newest
    if (!state.announced) {
      state.announced = true
      return [{ type: 'samples', samples }]
    }
    return samples.map((sample) => ({ type: 'sample', sample }))
  }
  if (frame.sample.at <= state.newest) return []
  state.announced = true
  state.newest = frame.sample.at
  return [frame]
}

@Injectable()
export class PodMetricsService {
  private readonly logger = new Logger(PodMetricsService.name)

  constructor(
    private readonly sessions: SessionsService,
    private readonly drain: DrainStateService,
    @Optional() @Inject(POD_METRICS_BUS) private readonly bus: PodMetricsBus | null = null,
    @Optional() private readonly renewEveryMs: number = WATCH_LEASE_RENEW_EVERY_MS,
  ) {}

  async *watch(args: PodMetricsWatchArgs): AsyncGenerator<PodMetricsFrame> {
    await this.sessions.requireOwnedSession(args)
    const { bus } = this
    const { sessionId } = args
    if (bus === null) throw new ServiceUnavailableException(BUS_ABSENT)
    const state: WatchState = { announced: false, newest: 0 }
    const frames = leasedFrames<PodMetricsFrame>({
      subscribe: (listener) => bus.subscribe({ sessionId, listener }),
      requestWatch: (lease) => bus.requestWatch({ sessionId, ...lease }),
      capacity: METRICS_RING_SIZE,
      renewEveryMs: this.renewEveryMs,
      isLast: (frame) => frame.type === 'unavailable',
      signals: [args.signal, this.drain.signal],
    })
    for await (const frame of frames) {
      yield* freshFrames({ frame, state })
      if (frame.type === 'unavailable') this.logger.warn({ sessionId, reason: frame.reason })
    }
  }
}
