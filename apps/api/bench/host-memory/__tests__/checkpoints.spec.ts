import { beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { toThreadId } from '@dltech/atlas-core'
import { createDb } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { RecordCache } from '@dltech/atlas-host'

import { controlEventSchema } from '../../../src/agent/registered-plugins'
import { productionHostViews } from '../../../src/agent/testing/production-host-views'
import { seedCheckpoints } from '../checkpoints'
import { seedHistory } from '../seed'

const testDb = useTestDatabase()

const SESSION = 'bench-checkpoint-views'
const THREAD = `thread-${SESSION}`

describe('checkpoint seeding with the production views', () => {
  let plane: ControlPlane

  beforeEach(async () => {
    plane = new ControlPlane({
      store: new PostgresControlStore(createDb(testDb().pool)),
      eventSchema: controlEventSchema,
    })
    await plane.createSession({
      sessionId: SESSION,
      userId: 'user-1',
      projectId: 'proj-1',
      mainThreadId: THREAD,
    })
    await seedHistory({
      plane,
      sessionId: SESSION,
      threadId: THREAD,
      shape: { events: 70, compact: false, seed: 1 },
    })
  })

  it('writes a checkpoint the host claims when it registers the same views', async () => {
    await seedCheckpoints({
      plane,
      threadIds: [THREAD],
      seed: { kind: 'fresh' },
      views: productionHostViews,
    })

    const { report } = await RecordCache.loadMeasured({
      plane,
      threadId: toThreadId(THREAD),
      views: productionHostViews,
    })

    expect(String(report.path)).toBe('checkpoint')
  })

  it('is ignored by a host that registers other views', async () => {
    await seedCheckpoints({ plane, threadIds: [THREAD], seed: { kind: 'fresh' }, views: [] })

    const { report } = await RecordCache.loadMeasured({
      plane,
      threadId: toThreadId(THREAD),
      views: productionHostViews,
    })

    expect(String(report.path)).toBe('cold')
  })
})
