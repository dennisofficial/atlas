import {
  applyCleared,
  applyWaiting,
  waitEpisodeGroupKey,
} from '../../../model-recovery/waiting-projector'
import type { WaitingForModel } from '../../../model-recovery/waiting'
import type { RecordEvent } from '../../event'

export type WaitsFold = {
  unresolved: ReadonlyMap<string, WaitingForModel>
  latest: ReadonlyMap<string, { seq: number; at: string }>
}

export const initial: WaitsFold = { unresolved: new Map(), latest: new Map() }

export const stepWaits = (fold: WaitsFold, event: RecordEvent): WaitsFold => {
  if (event.type === 'model-waiting') {
    const unresolved = new Map(fold.unresolved)
    applyWaiting({ unresolved, event })
    const key = waitEpisodeGroupKey(event.waiting.episode)
    return {
      unresolved,
      latest: new Map(fold.latest).set(key, { seq: event.seq, at: event.at }),
    }
  }
  if (event.type !== 'model-wait-cleared') return fold
  const unresolved = new Map(fold.unresolved)
  applyCleared({ unresolved, event })
  if (unresolved.size === fold.unresolved.size) return fold
  const latest = new Map(fold.latest)
  latest.delete(waitEpisodeGroupKey(event.episode))
  return { unresolved, latest }
}

export const waitingOfFold = (fold: WaitsFold): readonly WaitingForModel[] => [
  ...fold.unresolved.values(),
]
