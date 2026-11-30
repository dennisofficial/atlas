import type { Db } from '@dltech/atlas-db'
import { PG_CLOUD_CHANGED_CHANNEL, type CloudChanged } from '@dltech/atlas-protocol'

export const notifyCloudChanged = async (args: { db: Db; change: CloudChanged }): Promise<void> => {
  const payload = JSON.stringify(args.change)
  await args.db.query(
    args.db.raw
      .sql`SELECT (pg_notify(${PG_CLOUD_CHANGED_CHANNEL}, ${payload}) IS NULL)::text AS "sent"`
      .returnsRow({ sent: 'pg/text@1' })
      .build(),
  )
}
