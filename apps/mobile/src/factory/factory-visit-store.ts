import { pageVisitFrom, pageVisitOf } from '@dltech/atlas-client/routines'

import type { JsonStore } from '../storage/json-store'

const storedVisitOf = async ({ store, scope }: { store: JsonStore; scope: string }) => {
  const held = await store.read(scope).catch(() => undefined)
  return pageVisitFrom(typeof held === 'string' ? held : null)
}

export const recordFactoryVisit = async ({
  store,
  scope,
  now,
}: {
  store: JsonStore
  scope: string
  now: number
}): Promise<string | null> => {
  const visit = pageVisitOf({ stored: await storedVisitOf({ store, scope }), now })
  await store.write(scope, JSON.stringify(visit)).catch(() => undefined)
  return visit.since
}
