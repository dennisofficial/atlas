import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { defaultShouldDehydrateQuery, type Query, type QueryClient } from '@tanstack/react-query'
import type {
  PersistedClient,
  PersistQueryClientOptions,
} from '@tanstack/react-query-persist-client'
import { z } from 'zod'

import { sessionSummarySchema } from '@dltech/atlas-protocol'
import { projectListSchema } from '@dltech/atlas-wire/web'

import { resetAnalytics } from './analytics/analytics'
import type { SessionAccess } from './auth-api'
import { PROJECTS_KEY, SESSION_QUERY_KEY, SESSIONS_KEY } from './cloud-keys'

export const CLOUD_CACHE_KEY = 'atlas:cloud-cache'
export const LEGACY_CLOUD_CACHE_KEYS = ['atlas:sidebar-v2-sessions'] as const
export const CLOUD_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
export const CLOUD_CACHE_BUSTER = '1'

const signedInAccessSchema = z.object({
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  active: z.literal(true),
  userId: z.string().min(1),
})

const boxed = <TSchema extends z.ZodType>(schema: TSchema) => z.object({ value: schema })

const signedInSessionSchema = boxed(signedInAccessSchema)

const persistedDataSchemas: ReadonlyMap<unknown, z.ZodType> = new Map<unknown, z.ZodType>([
  [SESSION_QUERY_KEY, signedInSessionSchema],
  [PROJECTS_KEY, boxed(projectListSchema)],
  [SESSIONS_KEY, z.array(z.object(sessionSummarySchema.shape))],
])

const signedInUserIdOf = (data: unknown): string | undefined => {
  const parsed = signedInSessionSchema.safeParse(data)
  return parsed.success ? parsed.data.value.userId : undefined
}

const cachedUserIdOf = (client: QueryClient): string | undefined =>
  signedInUserIdOf(client.getQueryData([SESSION_QUERY_KEY]))

const isValidPersistedData = (args: { key: unknown; data: unknown }): boolean =>
  persistedDataSchemas.get(args.key)?.safeParse(args.data).success === true

export const shouldPersistQuery =
  (client: QueryClient) =>
  (query: Query): boolean =>
    defaultShouldDehydrateQuery(query) &&
    persistedDataSchemas.has(query.queryKey[0]) &&
    cachedUserIdOf(client) !== undefined

export function restorableClientOf(persisted: PersistedClient): PersistedClient {
  const queries = persisted.clientState.queries.filter((query) =>
    isValidPersistedData({ key: query.queryKey[0], data: query.state.data }),
  )
  const signedIn = queries.some(
    (query) =>
      query.queryKey[0] === SESSION_QUERY_KEY && signedInUserIdOf(query.state.data) !== undefined,
  )
  return {
    ...persisted,
    clientState: { ...persisted.clientState, queries: signedIn ? queries : [] },
  }
}

const browserStorage = (): Storage | undefined => {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

export function forgetCloudCache(): void {
  const storage = browserStorage()
  try {
    for (const key of [CLOUD_CACHE_KEY, ...LEGACY_CLOUD_CACHE_KEYS]) storage?.removeItem(key)
  } catch {}
}

export const cloudCachePersistOptions = (
  client: QueryClient,
): Omit<PersistQueryClientOptions, 'queryClient'> => ({
  persister: createAsyncStoragePersister({
    storage: browserStorage(),
    key: CLOUD_CACHE_KEY,
    deserialize: (raw) => restorableClientOf(JSON.parse(raw)),
  }),
  maxAge: CLOUD_CACHE_MAX_AGE_MS,
  buster: CLOUD_CACHE_BUSTER,
  dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery(client) },
})

export const isFromEarlierPage = (args: { updatedAt: number; pageStartedAt: number }): boolean =>
  args.updatedAt > 0 && args.updatedAt < args.pageStartedAt

export function markRestoredQueriesStale(args: {
  client: QueryClient
  pageStartedAt: number
}): Promise<void> {
  return args.client.invalidateQueries({
    predicate: (query) =>
      isFromEarlierPage({
        updatedAt: query.state.dataUpdatedAt,
        pageStartedAt: args.pageStartedAt,
      }),
    refetchType: 'none',
  })
}

const isOtherThanSession = (query: Query): boolean => query.queryKey[0] !== SESSION_QUERY_KEY

export function reconcileCachedAccount(args: {
  client: QueryClient
  access: SessionAccess | null
}): void {
  const { client, access } = args
  const cachedUserId = cachedUserIdOf(client)
  if (cachedUserId === undefined) return
  const signedInUserId = access?.active === true ? access.userId : undefined
  if (signedInUserId === cachedUserId) return
  forgetCloudCache()
  resetAnalytics()
  if (signedInUserId === undefined) {
    client.removeQueries({ predicate: isOtherThanSession })
    return
  }
  void client.resetQueries({ predicate: isOtherThanSession })
}
