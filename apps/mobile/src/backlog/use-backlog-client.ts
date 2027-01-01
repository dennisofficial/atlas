import { useMemo } from 'react'

import { useAuth } from '../auth/auth-provider'
import { type BacklogApi, backlogApi } from './backlog-api'

export const useBacklogClient = (): BacklogApi | null => {
  const { api } = useAuth()
  return useMemo(() => (api === undefined ? null : backlogApi({ api })), [api])
}
