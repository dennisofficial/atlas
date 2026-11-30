import type { Db } from '@dltech/atlas-db'

export type SettingLayers = {
  user: ReadonlyMap<string, string>
  group: ReadonlyMap<string, string>
  project: ReadonlyMap<string, string>
}

export enum ELayer {
  User = 0,
  Group = 1,
  Project = 2,
}

const ROW_SHAPE = { layer: 'pg/int4@1', key: 'pg/text@1', value: 'pg/text@1' } as const

const userOnlyStatementOf = (args: { db: Db; userId: string }) =>
  args.db.raw.sql`
    SELECT ${ELayer.User}::int AS "layer", "key", "value"
      FROM "CloudSetting"
     WHERE "userId" = ${args.userId}`
    .returnsRow(ROW_SHAPE)
    .build()

const scopedStatementOf = (args: { db: Db; userId: string; projectId: string }) =>
  args.db.raw.sql`
    SELECT ${ELayer.User}::int AS "layer", "key", "value"
      FROM "CloudSetting"
     WHERE "userId" = ${args.userId}
    UNION ALL
    SELECT ${ELayer.Group}::int AS "layer", "key", "value"
      FROM "GroupSetting"
     WHERE "groupId" = (SELECT "groupId" FROM "Project" WHERE "id" = ${args.projectId})
    UNION ALL
    SELECT ${ELayer.Project}::int AS "layer", "key", "value"
      FROM "ProjectSetting"
     WHERE "projectId" = ${args.projectId}`
    .returnsRow(ROW_SHAPE)
    .build()

export async function settingLayersOf(args: {
  db: Db
  userId: string
  projectId: string | null
}): Promise<SettingLayers> {
  const rows = await args.db.query(
    args.projectId === null
      ? userOnlyStatementOf({ db: args.db, userId: args.userId })
      : scopedStatementOf({ db: args.db, userId: args.userId, projectId: args.projectId }),
  )
  return layersOfRows(rows)
}

export type SettingRow = { layer: number; key: string; value: string }

export const layersOfRows = (rows: readonly SettingRow[]): SettingLayers => {
  const layers: SettingLayers = { user: new Map(), group: new Map(), project: new Map() }
  const maps: Record<ELayer, Map<string, string>> = {
    [ELayer.User]: layers.user as Map<string, string>,
    [ELayer.Group]: layers.group as Map<string, string>,
    [ELayer.Project]: layers.project as Map<string, string>,
  }
  for (const row of rows) maps[row.layer as ELayer]?.set(row.key, row.value)
  return layers
}

export const mergedSettingsOf = (layers: SettingLayers): ReadonlyMap<string, string> =>
  new Map([...layers.user, ...layers.group, ...layers.project])

export async function scopedSettingsOf(args: {
  db: Db
  userId: string
  projectId: string | null
}): Promise<ReadonlyMap<string, string>> {
  return mergedSettingsOf(await settingLayersOf(args))
}
