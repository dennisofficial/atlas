import { z } from 'zod'

import type { RecordBody } from './event'

export const CLOUD_SYNC_KIND = 'cloud-sync'

export const CLOUD_SYNC_KEY_PREFIX = 'cloud-sync:'

export enum ECloudSyncKey {
  Files = 'cloud-sync:files',
  Signing = 'cloud-sync:signing',
}

export type CloudSyncEntry = { version: string; detail?: unknown }

export type CloudSynced = Readonly<Partial<Record<ECloudSyncKey, CloudSyncEntry>>>

type Fact = { key: string; kind: string; value?: unknown }

type FactDraft = Extract<RecordBody, { type: 'fact-recorded' }>

const entrySchema: z.ZodType<CloudSyncEntry> = z.object({
  version: z.string().min(1),
  detail: z.unknown().optional(),
})

const KEYS: readonly ECloudSyncKey[] = Object.values(ECloudSyncKey)

const keyOf = (key: string): ECloudSyncKey | undefined => KEYS.find((known) => known === key)

export const cloudSyncedOf = (facts: readonly Fact[]): CloudSynced => {
  const synced: Partial<Record<ECloudSyncKey, CloudSyncEntry>> = {}
  for (const fact of facts) {
    if (fact.kind !== CLOUD_SYNC_KIND) continue
    const key = keyOf(fact.key)
    if (key === undefined) continue
    const entry = entrySchema.safeParse(fact.value)
    if (entry.success) synced[key] = entry.data
  }
  return synced
}

export const cloudSyncFactsOf = (synced: CloudSynced | undefined): FactDraft[] =>
  KEYS.flatMap((key) => {
    const entry = synced?.[key]
    if (entry === undefined) return []
    return [{ type: 'fact-recorded', key, kind: CLOUD_SYNC_KIND, value: entry }]
  })
