import { factoryVisitFrom, factoryVisitOf } from '@dltech/atlas-client/factory'

import type { JsonStore } from '../storage/json-store'

const storedVisitOf = async ({ store, scope }: { store: JsonStore; scope: string }) => {
  const held = await store.read(scope).catch(() => undefined)
  return factoryVisitFrom(typeof held === 'string' ? held : null)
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
  const visit = factoryVisitOf({ stored: await storedVisitOf({ store, scope }), now })
  await store.write(scope, JSON.stringify(visit)).catch(() => undefined)
  return visit.since
}
