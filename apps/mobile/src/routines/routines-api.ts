import type { ApiClient } from '@dltech/atlas-api-router'
import type {
  Routine,
  RoutineRemoveOutput,
  RoutineRunOutput,
  RoutineRunRow,
} from '@dltech/atlas-protocol'

export type RoutinesApi = {
  list: () => Promise<Routine[]>
  get: (args: { routineId: string }) => Promise<Routine>
  runs: (args: { routineId: string; limit: number }) => Promise<RoutineRunRow[]>
  setEnabled: (args: { routineId: string; enabled: boolean }) => Promise<Routine>
  runNow: (args: { routineId: string }) => Promise<RoutineRunOutput>
  remove: (args: { routineId: string }) => Promise<RoutineRemoveOutput>
}

export const routinesApi = ({ api }: { api: ApiClient }): RoutinesApi => ({
  list: async () => [...(await api.routines.list.query({})).routines],
  get: ({ routineId }) => api.routines.get.query({ routineId }),
  runs: async ({ routineId, limit }) => [
    ...(await api.routines.runs.query({ routineId, limit })).runs,
  ],
  setEnabled: ({ routineId, enabled }) => api.routines.update.mutate({ routineId, enabled }),
  runNow: ({ routineId }) => api.routines.runNow.mutate({ routineId }),
  remove: ({ routineId }) => api.routines.remove.mutate({ routineId }),
})
