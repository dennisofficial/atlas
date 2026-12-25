import {
  chainEvents,
  EMessageOrigin,
  toRunId,
  toThreadId,
  type SpawnFile,
} from '@dltech/atlas-core'
import {
  ControlPlane,
  ControlStorePort,
  type ControlTx,
  type ListDueRoutinesParams,
  type ListRoutineRunsParams,
  type ListRoutinesParams,
  type ReadCheckpointsParams,
  type ReadRoutineForUserParams,
  type RoutineRow,
  type RoutineRunRow,
} from '@dltech/atlas-control'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'

const SEED_HOST_ID = 2_000_000_000

class JoinedStore extends ControlStorePort {
  constructor(
    private readonly owner: ControlStorePort,
    private readonly tx: ControlTx,
  ) {
    super()
  }

  transact<T>(work: (tx: ControlTx) => Promise<T>): Promise<T> {
    return work(this.tx)
  }

  readCheckpoints(params: ReadCheckpointsParams) {
    return this.owner.readCheckpoints(params)
  }

  listDueRoutines(params: ListDueRoutinesParams): Promise<RoutineRow[]> {
    return this.owner.listDueRoutines(params)
  }

  listRoutines(params: ListRoutinesParams): Promise<RoutineRow[]> {
    return this.owner.listRoutines(params)
  }

  readRoutineForUser(params: ReadRoutineForUserParams): Promise<RoutineRow | undefined> {
    return this.owner.readRoutineForUser(params)
  }

  listRoutineRuns(params: ListRoutineRunsParams): Promise<RoutineRunRow[]> {
    return this.owner.listRoutineRuns(params)
  }

  listTerminals(params: { sessionId: string }) {
    return this.owner.listTerminals(params)
  }

  readTerminal(params: { sessionId: string; terminalId: string }) {
    return this.owner.readTerminal(params)
  }

  createTerminal(params: Parameters<ControlStorePort['createTerminal']>[0]) {
    return this.owner.createTerminal(params)
  }

  renameTerminal(params: { sessionId: string; terminalId: string; name: string }) {
    return this.owner.renameTerminal(params)
  }

  markTerminalOpen(params: { sessionId: string; terminalId: string }) {
    return this.owner.markTerminalOpen(params)
  }

  endTerminal(params: Parameters<ControlStorePort['endTerminal']>[0]) {
    return this.owner.endTerminal(params)
  }

  endTerminals(params: Parameters<ControlStorePort['endTerminals']>[0]) {
    return this.owner.endTerminals(params)
  }

  deleteTerminal(params: { sessionId: string; terminalId: string }) {
    return this.owner.deleteTerminal(params)
  }
}

const seedPrepared = async (args: {
  plane: ControlPlane
  sessionId: string
  threadId: string
  instanceId: string | undefined
}): Promise<void> => {
  const { plane } = args
  const { epoch } = await plane.grant({ sessionId: args.sessionId, hostId: SEED_HOST_ID })
  const head = await plane.head({ threadId: args.threadId })
  const outcome = await plane.append({
    threadId: args.threadId,
    epoch,
    events: chainEvents({
      threadId: toThreadId(args.threadId),
      runId: toRunId('seed-prepared'),
      epoch,
      at: new Date().toISOString(),
      bodies: [
        args.instanceId === undefined
          ? { type: 'workspace-prepared' }
          : { type: 'workspace-prepared', instanceId: args.instanceId },
      ],
      from: head,
    }),
  })
  if (!outcome.ok) throw new Error(`seeding prepared refused: ${JSON.stringify(outcome.refusal)}`)
  await plane.revoke({ sessionId: args.sessionId, wantsHolder: false })
}

export type SeedSessionArgs = {
  store: ControlStorePort
  sessionId: string
  text?: string | undefined
  prepared: boolean
  preparedInstanceId?: string | undefined
  files?: readonly SpawnFile[] | undefined
  teammate?: boolean | undefined
}

export const spawnerSessionIdOf = (sessionId: string): string => `${sessionId}-spawner`

const createSeededSession = async (args: {
  plane: ControlPlane
  sessionId: string
  mainThreadId: string
  teammate: boolean
}): Promise<void> => {
  if (!args.teammate) {
    await args.plane.createSession({
      sessionId: args.sessionId,
      userId: 'user-1',
      projectId: 'proj-1',
      mainThreadId: args.mainThreadId,
    })
    return
  }
  const spawnerSessionId = spawnerSessionIdOf(args.sessionId)
  await args.plane.createSession({
    sessionId: spawnerSessionId,
    userId: 'user-1',
    projectId: 'proj-1',
    mainThreadId: `thread-${spawnerSessionId}`,
  })
  const spawned = await args.plane.spawnPeer({
    spawnerSessionId,
    sessionId: args.sessionId,
    mainThreadId: args.mainThreadId,
    nested: true,
  })
  if ('refused' in spawned) throw new Error(`seeding teammate refused: ${spawned.refused}`)
}

export type NewSessionArgs = Omit<SeedSessionArgs, 'store' | 'prepared'> & {
  prepared?: boolean
}

export const seedSession = async (args: SeedSessionArgs): Promise<string> => {
  const mainThreadId = `thread-${args.sessionId}`
  await args.store.transact(async (tx) => {
    const plane = new ControlPlane({ store: new JoinedStore(args.store, tx) })
    await createSeededSession({
      plane,
      sessionId: args.sessionId,
      mainThreadId,
      teammate: args.teammate === true,
    })
    if (args.prepared) {
      await seedPrepared({
        plane,
        sessionId: args.sessionId,
        threadId: mainThreadId,
        instanceId: args.preparedInstanceId,
      })
    }
    if (args.text === undefined) return
    await plane.post({
      sessionId: args.sessionId,
      kind: INBOX_KIND_MESSAGE,
      payload: JSON.stringify({
        text: args.text,
        via: args.teammate === true ? EMessageOrigin.PeerAgent : EMessageOrigin.Operator,
        ...(args.files === undefined ? {} : { files: args.files }),
      }),
    })
  })
  return mainThreadId
}
