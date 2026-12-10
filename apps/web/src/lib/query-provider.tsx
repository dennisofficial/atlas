'use client'

import type { QueryClient } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { useCallback, useState, type ReactNode } from 'react'

import { cloudCachePersistOptions, markRestoredQueriesStale } from './cloud-cache'
import { sharedQueryClient } from './query-client'

export function PersistedQueryProvider({
  client,
  children,
}: {
  client: QueryClient
  children: ReactNode
}) {
  const [persistOptions] = useState(() => cloudCachePersistOptions(client))
  const handleRestored = useCallback(
    () => markRestoredQueriesStale({ client, pageStartedAt: performance.timeOrigin }),
    [client],
  )
  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={persistOptions}
      onSuccess={handleRestored}
    >
      {children}
    </PersistQueryClientProvider>
  )
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(sharedQueryClient)
  return <PersistedQueryProvider client={client}>{children}</PersistedQueryProvider>
}
