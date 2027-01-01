import type { LogPort } from '@dltech/atlas-observability'
import {
  POD_METRICS_WATCH_CHANNEL,
  podMetricsChannel,
  podMetricsFrameSchema,
  podMetricsWatchSchema,
  type PodMetricsFrame,
  type PodMetricsWatch,
} from '@dltech/atlas-protocol'

import { createWatchBus, type WatchUnsubscribe } from './watch-bus'

export type PodMetricsUnsubscribe = WatchUnsubscribe

export type PodMetricsBus = {
  requestWatch(request: PodMetricsWatch): Promise<void>
  onWatch(listener: (request: PodMetricsWatch) => void): () => void
  publish(args: { sessionId: string; frame: PodMetricsFrame }): Promise<void>
  subscribe(args: {
    sessionId: string
    listener: (frame: PodMetricsFrame) => void
  }): Promise<PodMetricsUnsubscribe>
  close(): Promise<void>
}

export const createPodMetricsBus = (args: {
  url: string
  log?: LogPort | undefined
}): PodMetricsBus => {
  const bus = createWatchBus({
    ...args,
    subject: 'pod metrics',
    watchChannel: POD_METRICS_WATCH_CHANNEL,
    watchSchema: podMetricsWatchSchema,
    frameSchema: podMetricsFrameSchema,
  })
  return {
    requestWatch: bus.requestWatch,
    onWatch: bus.onWatch,
    publish: ({ sessionId, frame }) =>
      bus.publish({ channel: podMetricsChannel(sessionId), frame }),
    subscribe: ({ sessionId, listener }) =>
      bus.subscribe({ channel: podMetricsChannel(sessionId), listener }),
    close: bus.close,
  }
}
