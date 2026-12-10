'use client'

import { useQueryClient } from '@tanstack/react-query'

import { sessionAccess, type SessionAccess } from './auth-api'
import { reconcileCachedAccount } from './cloud-cache'
import { SESSION_QUERY_KEY } from './cloud-keys'
import { useCloudQuery, type CloudQuery } from './use-cloud-query'

export { SESSION_QUERY_KEY }

export const useSessionQuery = (): CloudQuery<SessionAccess | null> => {
  const client = useQueryClient()
  return useCloudQuery({
    key: SESSION_QUERY_KEY,
    load: async () => {
      const access = await sessionAccess()
      reconcileCachedAccount({ client, access })
      return access
    },
    retry: 0,
  })
}
