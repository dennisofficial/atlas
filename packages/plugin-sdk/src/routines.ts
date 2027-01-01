import type {
  FolderAccess,
  Routine,
  RoutineCreateInput,
  RoutineRemoveOutput,
  RoutineRunOutput,
  RoutineUpdateInput,
} from '@dltech/atlas-protocol'

import { EMPTY_FACTORY, type PodFactory } from './factory'
import { EMPTY_ROUTINE_KPIS, type PodRoutineKpis } from './routine-kpis'

export type PodRoutineInput = Omit<RoutineCreateInput, 'projectId'>

export type PodRoutineFolder = { own: true } | { own: false; access: FolderAccess }

export type PodRoutines = {
  list(): Promise<readonly Routine[]>
  get(args: { routineId: string }): Promise<Routine>
  create(input: PodRoutineInput): Promise<Routine>
  update(input: RoutineUpdateInput): Promise<Routine>
  remove(args: { routineId: string }): Promise<RoutineRemoveOutput>
  run(args: { routineId: string }): Promise<RoutineRunOutput>
  folder(args: { routineId: string }): Promise<PodRoutineFolder>
  kpis: PodRoutineKpis
  factory: PodFactory
}

const noRoutines = (): never => {
  throw new Error('this session cannot reach the routines of a project')
}

export const EMPTY_ROUTINES: PodRoutines = Object.freeze({
  list: async () => noRoutines(),
  get: async () => noRoutines(),
  create: async () => noRoutines(),
  update: async () => noRoutines(),
  remove: async () => noRoutines(),
  run: async () => noRoutines(),
  folder: async () => noRoutines(),
  kpis: EMPTY_ROUTINE_KPIS,
  factory: EMPTY_FACTORY,
})
