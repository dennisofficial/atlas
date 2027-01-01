import type { JsonValue, KpiPoint } from '@dltech/atlas-core'
import { routineKpiSchema, type RoutineKpi } from '@dltech/atlas-protocol'
import { z } from 'zod'

import { onceInReceipt } from './effect-receipts'
import type { ControlStorePort, ControlTx, EffectReceiptKey, RoutineRow } from './port'
import {
  changeRoutineKpiIn,
  defineRoutineKpiIn,
  kpisOfRoutineIn,
  recordRoutineKpiIn,
  removeRoutineKpiIn,
  type RoutineKpiDraft,
  type RoutineKpiPatch,
} from './routine-kpi-ops'
import { routineKpisIn } from './routine-kpi-views'
import { RoutineNotFoundError } from './routine-service'

export type RoutineKpiScope = {
  userId: string
  routineId: string
  projectId?: string | undefined
}

type Written = RoutineKpiScope & { receipt?: EffectReceiptKey | undefined }

const removalSchema = z.strictObject({ removed: z.boolean(), kpis: z.array(routineKpiSchema) })

export type RoutineKpiRemoval = z.infer<typeof removalSchema>

const ownedIn = ({
  routine,
  scope,
}: {
  routine: RoutineRow | undefined
  scope: RoutineKpiScope
}): RoutineRow => {
  const owned =
    routine?.userId === scope.userId &&
    (scope.projectId === undefined || routine.projectId === scope.projectId)
  if (routine === undefined || !owned) throw new RoutineNotFoundError(scope.routineId)
  return routine
}

export class RoutineKpis {
  constructor(
    private readonly deps: {
      store: ControlStorePort
      nowIn: (tx: ControlTx) => Promise<string>
    },
  ) {}

  async list(scope: RoutineKpiScope): Promise<RoutineKpi[]> {
    return this.deps.store.transact(async (tx) => {
      const { routineId } = ownedIn({ routine: await tx.readRoutine(scope.routineId), scope })
      return kpisOfRoutineIn({ tx, routineId })
    })
  }

  async ofRoutines(routineIds: readonly string[]): Promise<Map<string, RoutineKpi[]>> {
    return this.deps.store.transact((tx) => routineKpisIn({ tx, routineIds }))
  }

  async define(
    args: Written & { draft: RoutineKpiDraft; points?: readonly KpiPoint[] | undefined },
  ): Promise<RoutineKpi> {
    return this.write({
      request: args,
      decode: (result) => routineKpiSchema.parse(result),
      run: ({ tx, routine, at }) =>
        defineRoutineKpiIn({
          tx,
          routine,
          draft: args.draft,
          points: args.points ?? [],
          at,
        }),
    })
  }

  async change(args: Written & { key: string; patch: RoutineKpiPatch }): Promise<RoutineKpi> {
    return this.write({
      request: args,
      decode: (result) => routineKpiSchema.parse(result),
      run: ({ tx, routine, at }) =>
        changeRoutineKpiIn({ tx, routine, key: args.key, patch: args.patch, at }),
    })
  }

  async record(
    args: Written & { key: string; value: number; sessionId: string },
  ): Promise<RoutineKpi> {
    const { key, value, sessionId } = args
    return this.write({
      request: args,
      decode: (result) => routineKpiSchema.parse(result),
      run: ({ tx, routine, at }) => recordRoutineKpiIn({ tx, routine, key, value, sessionId, at }),
    })
  }

  async remove(args: Written & { key: string }): Promise<RoutineKpiRemoval> {
    return this.write({
      request: args,
      decode: (result) => removalSchema.parse(result),
      run: ({ tx, routine }) => removeRoutineKpiIn({ tx, routine, key: args.key }),
    })
  }

  private write<T extends RoutineKpi | RoutineKpiRemoval>(args: {
    request: Written
    decode: (result: JsonValue) => T
    run: (scope: { tx: ControlTx; routine: RoutineRow; at: string }) => Promise<T>
  }): Promise<T> {
    const { request } = args
    return this.deps.store.transact((tx) =>
      onceInReceipt({
        tx,
        receipt: request.receipt,
        decode: args.decode,
        encode: (value): JsonValue => value,
        run: async () => {
          const routine = ownedIn({
            routine: await tx.lockRoutine(request.routineId),
            scope: request,
          })
          return args.run({ tx, routine, at: await this.deps.nowIn(tx) })
        },
      }),
    )
  }
}
