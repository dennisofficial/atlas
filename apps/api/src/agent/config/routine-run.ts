import type { Db } from '@dltech/atlas-db'

import type { RoutineRun } from './agent-host-config'

export const routineRunOf = async ({
  db,
  session,
}: {
  db: Db
  session: { id: string; createdAt: Date; routineId: string | null }
}): Promise<RoutineRun | undefined> => {
  const { routineId } = session
  if (routineId === null) return undefined
  const kpi = await db.orm.public.RoutineKpi.where({ routineId }).select('id').first()
  return {
    routineId,
    snapshot: `${session.createdAt.toISOString()}-${session.id}`,
    hasKpis: kpi !== null,
  }
}
