import { retryOnConnectionLoss, type Db } from '@dltech/atlas-db'

import {
  ControlStorePort,
  type CheckpointRead,
  type ControlTerminalRow,
  type ControlTx,
  type CreateTerminalParams,
  type EndTerminalParams,
  type ListDueRoutinesParams,
  type ListRoutineRunsParams,
  type ListRoutinesParams,
  type ReadCheckpointsParams,
  type ReadRoutineForUserParams,
  type RoutineRow,
  type RoutineRunRow,
  type TerminalEndedReason,
} from '../port'
import { readCheckpointsIn } from './postgres-checkpoint-claim'
import { controlTxOf } from './postgres-control-tx'
import { dueRoutinesIn, routineRunsIn, userRoutineIn, userRoutinesIn } from './postgres-routines'
import {
  createTerminalIn,
  deleteTerminalIn,
  endSessionTerminalsIn,
  endTerminalIn,
  listTerminalsIn,
  markTerminalOpenIn,
  readTerminalIn,
  renameTerminalIn,
} from './postgres-terminals'

export class PostgresControlStore extends ControlStorePort {
  constructor(private readonly db: Db) {
    super()
  }

  transact<T>(work: (tx: ControlTx) => Promise<T>): Promise<T> {
    return retryOnConnectionLoss(() => this.db.transaction((tx) => work(controlTxOf(tx))))
  }

  readCheckpoints(params: ReadCheckpointsParams): Promise<CheckpointRead | undefined> {
    return retryOnConnectionLoss(() => readCheckpointsIn({ db: this.db, ...params }))
  }

  listDueRoutines(params: ListDueRoutinesParams): Promise<RoutineRow[]> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => dueRoutinesIn({ tx, ...params })),
    )
  }

  listRoutines(params: ListRoutinesParams): Promise<RoutineRow[]> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => userRoutinesIn({ tx, ...params })),
    )
  }

  readRoutineForUser(params: ReadRoutineForUserParams): Promise<RoutineRow | undefined> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => userRoutineIn({ tx, ...params })),
    )
  }

  listRoutineRuns(params: ListRoutineRunsParams): Promise<RoutineRunRow[]> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => routineRunsIn({ tx, ...params })),
    )
  }

  listTerminals(params: { sessionId: string }): Promise<ControlTerminalRow[]> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => listTerminalsIn({ tx, ...params })),
    )
  }

  readTerminal(params: {
    sessionId: string
    terminalId: string
  }): Promise<ControlTerminalRow | undefined> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => readTerminalIn({ tx, ...params })),
    )
  }

  createTerminal(params: CreateTerminalParams): Promise<ControlTerminalRow | undefined> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => createTerminalIn({ tx, ...params })),
    )
  }

  renameTerminal(params: {
    sessionId: string
    terminalId: string
    name: string
  }): Promise<ControlTerminalRow | undefined> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => renameTerminalIn({ tx, ...params })),
    )
  }

  markTerminalOpen(params: { sessionId: string; terminalId: string }): Promise<void> {
    return retryOnConnectionLoss(() =>
      this.db.transaction(async (tx) => {
        await markTerminalOpenIn({ tx, ...params })
      }),
    )
  }

  endTerminal(params: EndTerminalParams): Promise<ControlTerminalRow | undefined> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => endTerminalIn({ tx, ...params })),
    )
  }

  endTerminals(params: { sessionId: string; reason: TerminalEndedReason }): Promise<number> {
    return retryOnConnectionLoss(() =>
      this.db.transaction((tx) => endSessionTerminalsIn({ tx, ...params })),
    )
  }

  deleteTerminal(params: { sessionId: string; terminalId: string }): Promise<void> {
    return retryOnConnectionLoss(() =>
      this.db.transaction(async (tx) => {
        await deleteTerminalIn({ tx, ...params })
      }),
    )
  }
}
