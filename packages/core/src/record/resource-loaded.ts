import { z } from 'zod'

import { canonicalJson } from './canonical'
import type { RecordEvent } from './event'

export const resourceLoadedSchema = z.object({
  type: z.literal('resource-loaded'),
  resource: z.string().min(1),
  fingerprint: z.string().min(1),
  value: z.unknown(),
})

export type ResourceLoaded = {
  type: 'resource-loaded'
  resource: string
  fingerprint: string
  value: unknown
}

export type ResourceSnapshot = { fingerprint: string; value: unknown }

export const latestResourceOf = (args: {
  events: readonly RecordEvent[]
  resource: string
}): ResourceSnapshot | undefined => {
  for (let index = args.events.length - 1; index >= 0; index -= 1) {
    const event = args.events[index]
    if (event === undefined || event.type !== 'resource-loaded') continue
    if (event.resource !== args.resource) continue
    return { fingerprint: event.fingerprint, value: event.value }
  }
  return undefined
}

export const bodyOf = (event: RecordEvent): object => {
  const {
    id: _id,
    seq: _seq,
    threadId: _threadId,
    runId: _runId,
    parentRunId: _parentRunId,
    depth: _depth,
    at: _at,
    epoch: _epoch,
    prevHash: _prevHash,
    ...body
  } = event
  return body
}

export const repeatsLatestOf = (args: {
  events: readonly RecordEvent[]
  draft: { type: string }
}): boolean => {
  const latest = args.events.findLast((event) => event.type === args.draft.type)
  if (latest === undefined) return false
  return canonicalJson(bodyOf(latest)) === canonicalJson(args.draft)
}

export const loadedUnderCloudOf = (args: {
  fingerprint: string
  cloud: string
  directory: string
}): boolean => args.fingerprint.endsWith(`:${args.cloud}:${args.directory}`)

export const resourceFingerprintOf = (args: {
  instance: string
  seq: number | undefined
  cloud: string
  directory: string
}): string => `${args.instance}:${args.seq ?? 'unarmed'}:${args.cloud}:${args.directory}`
