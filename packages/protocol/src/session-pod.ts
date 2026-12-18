import { z } from 'zod'

import { METRICS_RING_SIZE, podSampleSchema } from './ops/metrics'

export const sessionWakeInputSchema = z.strictObject({
  sessionId: z.string().min(1),
})

export const sessionWakeOutputSchema = z.strictObject({
  state: z.enum(['awake', 'waking', 'elsewhere']),
})
export type SessionWakeInput = z.infer<typeof sessionWakeInputSchema>
export type SessionWakeOutput = z.infer<typeof sessionWakeOutputSchema>

export const sessionSleepPodInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  force: z.boolean().optional(),
})

export const sessionSleepPodOutputSchema = z.strictObject({ state: z.enum(['sleeping']) })
export type SessionSleepPodInput = z.infer<typeof sessionSleepPodInputSchema>
export type SessionSleepPodOutput = z.infer<typeof sessionSleepPodOutputSchema>

export const sessionHoldPodInputSchema = z.strictObject({
  sessionId: z.string().min(1),
})

export const sessionHoldPodOutputSchema = z.strictObject({
  held: z.boolean(),
})
export type SessionHoldPodInput = z.infer<typeof sessionHoldPodInputSchema>
export type SessionHoldPodOutput = z.infer<typeof sessionHoldPodOutputSchema>

export const sessionPodResourcesInputSchema = z.strictObject({
  sessionId: z.string().min(1),
})

export const sessionPodResourcesOutputSchema = z
  .strictObject({
    vcpus: z.number().int().min(1).optional(),
    memoryMb: z.number().int().min(1).optional(),
    pendingVcpus: z.number().int().min(1).optional(),
  })
  .nullable()

export type SessionPodResourcesInput = z.infer<typeof sessionPodResourcesInputSchema>
export type SessionPodResourcesOutput = z.infer<typeof sessionPodResourcesOutputSchema>

export const sessionPodMetricsInputSchema = z.strictObject({
  sessionId: z.string().min(1),
})

export const podMetricsFrameSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('samples'),
    samples: z.array(podSampleSchema).max(METRICS_RING_SIZE),
  }),
  z.strictObject({ type: z.literal('sample'), sample: podSampleSchema }),
  z.strictObject({ type: z.literal('unavailable'), reason: z.string() }),
])

export type SessionPodMetricsInput = z.infer<typeof sessionPodMetricsInputSchema>
export type PodMetricsFrame = z.infer<typeof podMetricsFrameSchema>

const isPodMetricsStream = (value: unknown): value is AsyncIterable<PodMetricsFrame> =>
  typeof (value as { [Symbol.asyncIterator]?: unknown })[Symbol.asyncIterator] === 'function'

export const podMetricsStreamOutputSchema =
  z.custom<AsyncIterable<PodMetricsFrame>>(isPodMetricsStream)
