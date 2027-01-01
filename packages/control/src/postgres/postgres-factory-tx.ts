import { factorySettingsOf } from '@dltech/atlas-core'
import { and, type Row, type Tx } from '@dltech/atlas-db'
import { z } from 'zod'

import type { FactoryProjectRow, FactoryTx } from '../factory-port'
import { toRoutineRow, toRoutineRunRow } from './postgres-rows'

const additionalReposSchema = z.array(z.object({ repo: z.string() })).catch([])

const projectRowOf = (row: Row<'Project'>): FactoryProjectRow => ({
  projectId: row.id,
  name: row.name,
  ownerUserId: row.ownerUserId,
  repos: [
    ...(row.repo === null ? [] : [row.repo]),
    ...additionalReposSchema.parse(row.additionalRepos).map((entry) => entry.repo),
  ],
  backlogLimit: row.backlogLimit,
  factory: factorySettingsOf(row.factory),
})

const groupAccessIn = async (params: { tx: Tx; projectId: string }) => {
  const { tx, projectId } = params
  const project = await tx.orm.public.Project.select('groupId').first({ id: projectId })
  const groupId = project?.groupId ?? null
  if (groupId === null) return []
  return [
    ...(await tx.orm.public.GroupAccessGrant.where({ groupId }).select('name').all()),
    ...(await tx.orm.public.GroupSecret.where({ groupId }).select('name').all()),
  ]
}

const accessNamesIn = async (params: {
  tx: Tx
  userId: string
  projectId: string
}): Promise<string[]> => {
  const { tx, userId, projectId } = params
  const rows = [
    ...(await tx.orm.public.UserAccessGrant.where({ userId }).select('name').all()),
    ...(await tx.orm.public.UserSecret.where({ userId }).select('name').all()),
    ...(await tx.orm.public.ProjectAccessGrant.where({ projectId }).select('name').all()),
    ...(await tx.orm.public.ProjectSecret.where({ projectId }).select('name').all()),
    ...(await groupAccessIn({ tx, projectId })),
  ]
  return rows.map((row) => row.name)
}

export const factoryTxOf = (tx: Tx): FactoryTx => ({
  async readFactoryProject(projectId) {
    const row = await tx.orm.public.Project.first({ id: projectId })
    return row === null ? undefined : projectRowOf(row)
  },
  async lockFactoryProject(projectId) {
    const row = await tx.orm.public.Project.where({ id: projectId }).forNoKeyUpdate().first()
    return row === null ? undefined : projectRowOf(row)
  },
  async writeFactoryProject({ projectId, factory, backlogLimit }) {
    await tx.orm.public.Project.where({ id: projectId }).update({ factory, backlogLimit })
  },
  async listProjectRoutines(projectId) {
    const rows = await tx.orm.public.Routine.where({ projectId })
      .orderBy([(routine) => routine.createdAt.asc(), (routine) => routine.name.asc()])
      .all()
    return rows.map(toRoutineRow)
  },
  async latestRoutineRun(routineId) {
    const row = await tx.orm.public.RoutineRun.where((run) =>
      and(run.routineId.eq(routineId), run.outcome.in(['started', 'failed'])),
    )
      .orderBy([(run) => run.at.desc(), (run) => run.id.desc()])
      .first()
    return row === null ? undefined : toRoutineRunRow(row)
  },
  async readAccessNames({ userId, projectId }) {
    return accessNamesIn({ tx, userId, projectId })
  },
  async readUserSetting({ userId, key }) {
    const row = await tx.orm.public.UserSetting.select('value').first({ userId, key })
    return row?.value
  },
})
