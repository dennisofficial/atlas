import type { QueryClient } from '@tanstack/react-query'

import { refreshBacklog } from '@/features/backlog/data/backlog-api'
import { refreshFactory } from '@/features/factory/data/factory-keys'
import { refreshRoutines } from '@/features/routines/data/routines-api'

import { requestProjectsRefresh } from './use-project-reorder'

export const feedRefreshOf = (client: QueryClient) => ({
  onProjectsChanged: (): void => {
    requestProjectsRefresh(client)
    void refreshFactory(client)
  },
  onBacklogChanged: (projectId: string | undefined): void => {
    void refreshBacklog({ client, projectId })
    void refreshFactory(client)
  },
  onRoutinesChanged: (): void => {
    void refreshRoutines(client)
    void refreshFactory(client)
  },
})
