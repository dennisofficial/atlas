import type { ControlPlane } from '@dltech/atlas-control'
import type { Pool } from '@dltech/atlas-db'

import { productionHostViews } from '../../src/agent/testing/production-host-views'

import { seedCheckpoints, type CheckpointSeed } from './checkpoints'
import { importProdSession, type ImportScope } from './prod-import'
import { seedHistory } from './seed'

export type SessionSource =
  | { kind: 'synthetic'; events: number; compact: boolean }
  | { kind: 'prod'; fixtureDir: string; scope: ImportScope; label: string }

export type BenchSession = {
  sessionId: string
  threadId: string
  events: number
  bytes: number
}

export const labelOf = (source: SessionSource): string =>
  source.kind === 'prod'
    ? `prod-${source.label}-${source.scope}`
    : `synthetic-${source.events}${source.compact ? '' : '-nocompact'}`

export const createBenchSession = async (args: {
  plane: ControlPlane
  pool: Pool
  newSession(sessionId: string): Promise<string>
  source: SessionSource
  checkpoint: CheckpointSeed
  sessionId: string
  index: number
}): Promise<BenchSession> => {
  const { source } = args
  if (source.kind === 'prod') {
    const imported = await importProdSession({
      pool: args.pool,
      plane: args.plane,
      fixtureDir: source.fixtureDir,
      index: args.index,
      scope: source.scope,
    })
    await seedCheckpoints({
      plane: args.plane,
      threadIds: imported.threadIds,
      seed: args.checkpoint,
      views: productionHostViews,
    })
    return {
      sessionId: imported.sessionId,
      threadId: imported.mainThreadId,
      events: imported.headSeq,
      bytes: imported.bytes,
    }
  }
  const threadId = await args.newSession(args.sessionId)
  const seeded = await seedHistory({
    plane: args.plane,
    sessionId: args.sessionId,
    threadId,
    shape: { events: source.events, compact: source.compact, seed: args.index + 1 },
  })
  await seedCheckpoints({
    plane: args.plane,
    threadIds: [threadId],
    seed: args.checkpoint,
    views: productionHostViews,
  })
  return { sessionId: args.sessionId, threadId, events: seeded.events, bytes: seeded.bytes }
}
