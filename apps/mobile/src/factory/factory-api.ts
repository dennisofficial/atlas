import type { ApiClient } from '@dltech/atlas-api-router'
import type {
  FactoryListOutput,
  FactoryTurnOnInput,
  FactoryView,
  RoutineUpdateInput,
} from '@dltech/atlas-protocol'

import { type RoutinesApi, routinesApi } from '../routines/routines-api'

export type FactoryApi = {
  list: (args: { since: string | null }) => Promise<FactoryListOutput>
  read: (args: { projectId: string; since: string | null }) => Promise<FactoryView>
  turnOn: (input: FactoryTurnOnInput) => Promise<FactoryView>
  turnOff: (args: { projectId: string }) => Promise<FactoryView>
  runPrompt: (args: { routineId: string }) => Promise<string>
  updateJob: (input: RoutineUpdateInput) => Promise<void>
  removeJob: (args: { routineId: string }) => Promise<void>
  routines: RoutinesApi
}

const sinceOf = (since: string | null): { since?: string } => (since === null ? {} : { since })

export const factoryApi = ({ api }: { api: ApiClient }): FactoryApi => {
  const routines = routinesApi({ api })
  return {
    list: ({ since }) => api.factory.list.query(sinceOf(since)),
    read: ({ projectId, since }) => api.factory.read.query({ projectId, ...sinceOf(since) }),
    turnOn: (input) => api.factory.turnOn.mutate(input),
    turnOff: (args) => api.factory.turnOff.mutate(args),
    runPrompt: async (args) => (await api.routines.runPrompt.query(args)).prompt,
    updateJob: async (input) => void (await routines.update(input)),
    removeJob: async (args) => void (await routines.remove(args)),
    routines,
  }
}
