export enum ELoopVerdict {
  Healthy = 'healthy',
  Stalled = 'stalled',
  Starved = 'starved',
}

export type LoopPolicy = {
  beatEveryMs: number
  stallMs: number
  windowMs: number
  minBeatRatio: number
}

export const DEFAULT_LOOP_POLICY: LoopPolicy = {
  beatEveryMs: 1_000,
  stallMs: 30_000,
  windowMs: 120_000,
  minBeatRatio: 0.2,
}

export function judgeLoop({
  beats,
  now,
  startedAt,
  policy,
}: {
  beats: readonly number[]
  now: number
  startedAt: number
  policy: LoopPolicy
}): ELoopVerdict {
  const lastBeat = beats.reduce((latest, beat) => Math.max(latest, beat), startedAt)
  if (now - lastBeat >= policy.stallMs) return ELoopVerdict.Stalled
  if (now - startedAt < policy.windowMs) return ELoopVerdict.Healthy
  const beatsInWindow = countBeatsInWindow({ beats, now, windowMs: policy.windowMs })
  const minimumBeats = (policy.windowMs / policy.beatEveryMs) * policy.minBeatRatio
  return beatsInWindow < minimumBeats ? ELoopVerdict.Starved : ELoopVerdict.Healthy
}

export function countBeatsInWindow({
  beats,
  now,
  windowMs,
}: {
  beats: readonly number[]
  now: number
  windowMs: number
}): number {
  return beats.filter((beat) => beat > now - windowMs && beat <= now).length
}
