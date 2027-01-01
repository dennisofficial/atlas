import { describe, expect, it } from 'bun:test'

import { EBacklogChange } from '@dltech/atlas-core'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import {
  backlogHelpers,
  OPERATOR,
  SCOPE,
  sessionActor,
} from '../src/testing/conformance/backlog-support'
import { T0 } from '../src/testing/conformance/support'

const LONGER_THAN_A_READ_MS = 400

describe('an answer that another answer and an archive overtake', () => {
  const testDb = useTestDatabase()

  it('leaves the archived session alone and posts nothing', async () => {
    const { db, pool } = testDb()
    await seedUser({ db, id: SCOPE.userId })
    await db.orm.public.Project.create({
      id: SCOPE.projectId,
      name: 'Atlas',
      ownerUserId: SCOPE.userId,
      createdById: SCOPE.userId,
      repo: null,
    })
    const plane = new ControlPlane({ store: new PostgresControlStore(db) })
    const backlog = backlogHelpers(plane)
    await backlog.add('first')
    await backlog.openSession('asker')
    const question = {
      question: 'Delete it?',
      options: ['Yes', 'No'],
      recommended: 'Yes',
      why: 'unused',
    }
    await backlog.change(1, { type: EBacklogChange.Ask, question }, sessionActor('asker'))
    const askedAt = (await backlog.read(1)).item.decision?.askedAt ?? ''

    const other = await pool.connect()
    await other.query('BEGIN')
    await other.query(`SELECT 1 FROM "public"."Session" WHERE "id" = 'asker' FOR UPDATE`)
    const answering = plane.backlog.answer({
      scope: SCOPE,
      by: OPERATOR,
      request: {
        number: 1,
        askedAt,
        answer: { option: 'Yes' },
        fresh: { sessionId: 'fresh', mainThreadId: 'fresh-thread' },
      },
    })
    await Promise.race([answering, Bun.sleep(LONGER_THAN_A_READ_MS)])
    await other.query(
      `UPDATE "public"."BacklogItem" SET "state" = 'found', "decision" = jsonb_set("decision", '{answer}', $1::jsonb)`,
      [JSON.stringify({ option: 'Yes', text: null, at: T0 })],
    )
    await other.query(`UPDATE "public"."Session" SET "archivedAt" = $1 WHERE "id" = 'asker'`, [T0])
    await other.query('COMMIT')
    other.release()

    expect(await answering).toMatchObject({ outcome: { ok: true }, delivery: null })
    expect((await plane.readSession({ sessionId: 'asker' }))?.archivedAt).toBe(T0)
    expect(await backlog.messages('asker')).toEqual([])
  })
})
