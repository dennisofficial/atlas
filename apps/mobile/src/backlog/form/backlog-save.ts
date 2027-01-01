import { backlogEditOf, type BacklogItemDraft, backlogSaveOf } from '@dltech/atlas-client/backlog'

import type { BacklogApi } from '../backlog-api'

export type TBacklogSaved = { ok: true; createdNumber?: number } | { ok: false; reason: string }

export const saveBacklogDraft = async ({
  client,
  projectId,
  number,
  before,
  draft,
}: {
  client: BacklogApi
  projectId: string
  number: number | undefined
  before: BacklogItemDraft
  draft: BacklogItemDraft
}): Promise<TBacklogSaved> => {
  const save = backlogSaveOf(draft)
  if (!save.ok) return save
  if (number === undefined) {
    const created = await client.add({ projectId, ...save.body })
    return { ok: true, createdNumber: created.number }
  }
  const changes = backlogEditOf({ before, after: save.body })
  if (changes === undefined) return { ok: true }
  const outcome = await client.update({ projectId, number, ...changes })
  return outcome.ok ? { ok: true } : { ok: false, reason: outcome.message }
}
