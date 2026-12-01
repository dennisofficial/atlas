import type { ControlPlane } from '@dltech/atlas-control'
import type { Pool } from '@dltech/atlas-db'

import { loadFixture, type FixtureEventRow, type ProdFixture } from './prod-fixture'
import { idMapOf, replaceIds, rewriteThread, tagOf } from './prod-rewrite'

const EVENT_BATCH_BYTES = 6_000_000
const LOCAL_USER = 'user-1'
const LOCAL_PROJECT = 'proj-1'

export type ImportScope = 'main' | 'all'

export type ImportedSession = {
  sessionId: string
  mainThreadId: string
  events: number
  bytes: number
  threads: number
  threadIds: string[]
  headSeq: number
}

const insertEvents = async (args: { pool: Pool; rows: readonly FixtureEventRow[] }) => {
  let batch: FixtureEventRow[] = []
  let size = 0
  const flush = async (): Promise<void> => {
    if (batch.length === 0) return
    await args.pool.query(
      `INSERT INTO "public"."Event" ("threadId","seq","id","epoch","type","runId","at","prevHash","hash","canonical")
       SELECT e."threadId", e."seq", e."id", e."epoch", e."type", e."runId", e."at", e."prevHash", e."hash", e."canonical"
       FROM jsonb_to_recordset($1::jsonb) AS e("threadId" text, "seq" int4, "id" text, "epoch" int4, "type" text,
         "runId" text, "at" timestamptz, "prevHash" text, "hash" text, "canonical" text)`,
      [JSON.stringify(batch)],
    )
    batch = []
    size = 0
  }
  for (const row of args.rows) {
    batch.push(row)
    size += row.canonical.length
    if (size >= EVENT_BATCH_BYTES) await flush()
  }
  await flush()
}

const importThread = async (args: {
  pool: Pool
  fixture: ProdFixture
  threadId: string
  map: ReadonlyMap<string, string>
  sessionId: string
  main: boolean
}) => {
  const rewritten = rewriteThread({ rows: args.fixture.eventsOf(args.threadId), map: args.map })
  const newId = replaceIds({ text: args.threadId, map: args.map })
  const source = args.fixture.threads.find((thread) => thread.id === args.threadId)
  const visibility = String(source?.visibility ?? '{"spans":[]}')
  if (args.main) {
    await args.pool.query(`UPDATE "public"."Thread" SET "visibility" = $2 WHERE "id" = $1`, [
      newId,
      visibility,
    ])
  } else {
    await args.pool.query(
      `INSERT INTO "public"."Thread" ("id","sessionId","headSeq","headHash","visibility","createdAt")
       VALUES ($1,$2,0,$3,$4,$5)`,
      [newId, args.sessionId, rewritten.headHash, visibility, source?.createdAt ?? new Date()],
    )
  }
  await insertEvents({ pool: args.pool, rows: rewritten.rows })
  await args.pool.query(
    `UPDATE "public"."Thread" SET "headSeq" = $2, "headHash" = $3 WHERE "id" = $1`,
    [newId, rewritten.headSeq, rewritten.headHash],
  )
  const bytes = rewritten.rows.reduce((sum, row) => sum + row.canonical.length, 0)
  return { ...rewritten, events: rewritten.rows.length, bytes }
}

const importSideRows = async (args: {
  pool: Pool
  fixture: ProdFixture
  map: ReadonlyMap<string, string>
  sessionId: string
  keep: (threadId: unknown) => boolean
  headHashes: ReadonlyMap<string, string>
  foldKey: string
}) => {
  const { pool, fixture, map } = args
  const swap = (text: unknown): string => replaceIds({ text: String(text), map })
  for (const row of fixture.inbox.filter(
    (entry) => entry.threadId === null || args.keep(entry.threadId),
  )) {
    await pool.query(
      `INSERT INTO "public"."InboxEntry" ("sessionId","inboxId","kind","payload","postedAt","consumedSeq","threadId","senderSessionId")
       VALUES ($1,$2,$3,$4,$5,$6,$7,NULL)`,
      [
        args.sessionId,
        row.inboxId,
        row.kind,
        swap(row.payload),
        row.postedAt,
        row.consumedSeq,
        row.threadId === null ? null : swap(row.threadId),
      ],
    )
  }
  for (const row of fixture.views.filter((view) => args.keep(view.threadId))) {
    let state = swap(row.state)
    for (const [oldHash, newHash] of args.headHashes) state = state.replaceAll(oldHash, newHash)
    await pool.query(
      `INSERT INTO "public"."SessionView" ("sessionId","threadId","atSeq","foldKey","state","updatedAt")
       VALUES ($1,$2,$3,$4,$5,now()) ON CONFLICT ("sessionId") DO UPDATE SET "threadId" = $2, "atSeq" = $3, "foldKey" = $4, "state" = $5`,
      [args.sessionId, swap(row.threadId), row.atSeq, args.foldKey, state],
    )
  }
  for (const blob of fixture.blobs) {
    await pool.query(
      `INSERT INTO "public"."Blob" ("hash","bytes","size","createdAt") VALUES ($1, decode($2,'base64'), $3, $4) ON CONFLICT DO NOTHING`,
      [blob.hash, blob.b64, blob.size, blob.createdAt],
    )
    await pool.query(
      `INSERT INTO "public"."BlobRef" ("hash","sessionId") VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [blob.hash, args.sessionId],
    )
  }
}

export const importProdSession = async (args: {
  pool: Pool
  plane: ControlPlane
  fixtureDir: string
  index: number
  scope: ImportScope
}): Promise<ImportedSession> => {
  const fixture = loadFixture(args.fixtureDir)
  const sourceSession = String(fixture.session.id)
  const map = idMapOf({ ids: [sourceSession, ...fixture.threadIds], tag: tagOf(args.index) })
  const sessionId = replaceIds({ text: sourceSession, map })
  const mainThreadId = replaceIds({ text: fixture.mainThreadId, map })
  await args.plane.createSession({
    sessionId,
    userId: LOCAL_USER,
    projectId: LOCAL_PROJECT,
    mainThreadId,
  })
  const threadIds = args.scope === 'all' ? fixture.threadIds : [fixture.mainThreadId]
  const keep = (threadId: unknown): boolean => threadIds.includes(String(threadId))
  const headHashes = new Map<string, string>()
  let events = 0
  let bytes = 0
  let maxEpoch = 0
  let headSeq = 0
  for (const threadId of threadIds) {
    const imported = await importThread({
      pool: args.pool,
      fixture,
      threadId,
      map,
      sessionId,
      main: threadId === fixture.mainThreadId,
    })
    const original = fixture.threads.find((thread) => thread.id === threadId)
    if (original !== undefined) headHashes.set(String(original.headHash), imported.headHash)
    events += imported.events
    bytes += imported.bytes
    maxEpoch = Math.max(maxEpoch, imported.maxEpoch)
    if (threadId === fixture.mainThreadId) headSeq = imported.headSeq
  }
  await importSideRows({
    pool: args.pool,
    fixture,
    map,
    sessionId,
    keep,
    headHashes,
    foldKey: args.plane.sessionViewKey(),
  })
  await args.pool.query(`UPDATE "public"."Lease" SET "epoch" = $2 WHERE "sessionId" = $1`, [
    sessionId,
    maxEpoch,
  ])
  await args.pool.query(`UPDATE "public"."Session" SET "nextInboxId" = $2 WHERE "id" = $1`, [
    sessionId,
    fixture.session.nextInboxId,
  ])
  return {
    sessionId,
    mainThreadId,
    events,
    bytes,
    threads: threadIds.length,
    threadIds: threadIds.map((threadId) => replaceIds({ text: String(threadId), map })),
    headSeq,
  }
}
