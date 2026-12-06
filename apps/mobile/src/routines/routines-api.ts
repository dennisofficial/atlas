import type { ApiClient } from '@dltech/atlas-api-router'
import type { Routine, RoutineRunOutput } from '@dltech/atlas-protocol'

export type RoutinesApi = {
  list: () => Promise<Routine[]>
  setEnabled: (args: { routineId: string; enabled: boolean }) => Promise<Routine>
  runNow: (args: { routineId: string }) => Promise<RoutineRunOutput>
}

export const routinesApi = ({ api }: { api: ApiClient }): RoutinesApi => ({
  list: async () => [...(await api.routines.list.query({})).routines],
  setEnabled: ({ routineId, enabled }) => api.routines.update.mutate({ routineId, enabled }),
  runNow: ({ routineId }) => api.routines.runNow.mutate({ routineId }),
})
