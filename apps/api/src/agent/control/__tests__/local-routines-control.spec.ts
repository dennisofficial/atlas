import { beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EPublisher } from '@dltech/atlas-core'
import { createDb } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { rigPodControlOf } from '../../testing/rig-pod-control'

const testDb = useTestDatabase()

const ROUTINE = { name: 'factory', prompt: 'run the factory', cron: '0 9 * * *', timezone: 'UTC' }

describe('routines created by an agent', () => {
  let plane: ControlPlane
  let db: ReturnType<typeof createDb>

  beforeEach(() => {
    db = createDb(testDb().pool)
    plane = new ControlPlane({ store: new PostgresControlStore(db) })
  })

  const routinesOf = () => {
    process.env.RIG_PROD_PORTS = '1'
    const control = rigPodControlOf({ db, plane })
    delete process.env.RIG_PROD_PORTS
    if (control === undefined) throw new Error('no pod control')
    return control.routines
  }

  const sessionOfPublisher = async (publisher: EPublisher): Promise<string> => {
    const sessionId = `session-${publisher}`
    await plane.createSession({
      sessionId,
      userId: 'user-1',
      projectId: 'proj-1',
      mainThreadId: `thread-${publisher}`,
      publisher,
    })
    return `thread-${publisher}`
  }

  it('takes the publisher of the session that creates it', async () => {
    const routines = routinesOf()
    const botThread = await sessionOfPublisher(EPublisher.AtlasBot)
    const operatorThread = await sessionOfPublisher(EPublisher.Operator)

    const fromBot = await routines.create({ threadId: botThread, stepKey: 'a', ...ROUTINE })
    const fromOperator = await routines.create({
      threadId: operatorThread,
      stepKey: 'b',
      ...ROUTINE,
    })

    expect(fromBot.publisher).toBe(EPublisher.AtlasBot)
    expect(fromOperator.publisher).toBe(EPublisher.Operator)
  })

  it('keeps a publisher the agent names', async () => {
    const botThread = await sessionOfPublisher(EPublisher.AtlasBot)

    const routine = await routinesOf().create({
      threadId: botThread,
      stepKey: 'a',
      ...ROUTINE,
      publisher: EPublisher.Operator,
    })

    expect(routine.publisher).toBe(EPublisher.Operator)
  })
})
