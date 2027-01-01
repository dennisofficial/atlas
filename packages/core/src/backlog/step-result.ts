import type { BacklogRefusal } from './change'
import type { BacklogEntry } from './entry'
import type { BacklogItem } from './item'

export type BacklogStep =
  | { ok: true; item: BacklogItem; entries: readonly BacklogEntry[] }
  | { ok: false; refusal: BacklogRefusal }
