import type { ControlPlane } from '@dltech/atlas-control'
import type { Routine } from '@dltech/atlas-protocol'

export const routinesWithKpis = async (args: {
  plane: ControlPlane
  routines: readonly Routine[]
}): Promise<Routine[]> => {
  if (args.routines.length === 0) return []
  const kpis = await args.plane.routineKpis.ofRoutines(
    args.routines.map((routine) => routine.routineId),
  )
  return args.routines.map((routine) => ({
    ...routine,
    kpis: kpis.get(routine.routineId) ?? [],
  }))
}

export const routineWithKpis = async (args: {
  plane: ControlPlane
  routine: Routine
}): Promise<Routine> => {
  const [routine] = await routinesWithKpis({ plane: args.plane, routines: [args.routine] })
  return routine ?? args.routine
}
