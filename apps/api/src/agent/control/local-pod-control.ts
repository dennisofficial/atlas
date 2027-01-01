import type { Db } from '@dltech/atlas-db'
import {
  RoutineInvalidError,
  RoutineNotFoundError,
  routineCreateOf,
  routineGetOf,
  routineListOf,
  routineRemoveOf,
  routineRunNowOf,
  routineUpdateOf,
  type ControlPlane,
} from '@dltech/atlas-control'
import { threadOwnerOf, type ThreadOwner } from '@dltech/atlas-control/postgres'
import { EPublisher } from '@dltech/atlas-core'
import type { PodControlClient } from '@dltech/atlas-host'
import type { PreviewReconciler, PreviewTunnels } from '@dltech/atlas-previews'

import type { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'
import type { ArtifactsPort } from './artifacts-port'
import { receiptOf } from './control-receipt'
import { gatewayKeyOf } from './gateway-key'
import { localArtifactsOf } from './local-artifacts-control'
import { localBacklogOf } from './local-backlog-control'
import { localFactoryOf } from './local-factory-control'
import { localMemoryOf } from './local-memory-control'
import { localRoutineFolderOf } from './local-routine-folder-control'
import { localRoutineKpisOf } from './local-routine-kpi-control'
import { localSubscriptionsOf } from './local-subscriptions-control'
import { imageModelOf } from './image-model-setting'
import { settingsVersionsOf } from './settings-versions'
import { scopedSettingsOf } from '../config/scoped-settings'
import type { RoutineFolderAccess } from '../runtime/routine-folder'

const NOT_IN_A_PROJECT = 'this session has no Atlas Cloud project, and routines belong to a project'

const routineRefused = (failure: unknown): never => {
  if (failure instanceof RoutineInvalidError || failure instanceof RoutineNotFoundError) {
    throw new Error(failure.message)
  }
  throw failure
}

const routineScopeOf = (owner: ThreadOwner): { userId: string; projectId: string } => {
  if (owner.projectId === null) throw new Error(NOT_IN_A_PROJECT)
  return { userId: owner.userId, projectId: owner.projectId }
}

export const localPodControlOf = (args: {
  db: Db
  previews: PreviewTunnels
  reconciler: PreviewReconciler
  podOf: (args: { threadId: string }) => Promise<string>
  cipher: SecretCipher
  plane: ControlPlane
  artifacts: ArtifactsPort | undefined
  routineFolders?: RoutineFolderAccess | undefined
}): PodControlClient => {
  const ownerOf = (threadId: string) => threadOwnerOf({ handle: args.db, threadId })
  const publisherOfThread = async (threadId: string): Promise<EPublisher> => {
    const thread = await args.plane.readThread({ threadId })
    if (thread === undefined) return EPublisher.Operator
    const session = await args.plane.readSession({ sessionId: thread.sessionId })
    return session?.publisher ?? EPublisher.Operator
  }

  return {
    artifacts: localArtifactsOf({ db: args.db, artifacts: args.artifacts, ownerOf }),
    backlog: localBacklogOf({ db: args.db, plane: args.plane }),
    settingsVersions: async ({ threadId }) => await settingsVersionsOf({ db: args.db, threadId }),
    exposePort: async ({ threadId, port }) => {
      const owner = await ownerOf(threadId)
      const podSessionId = await args.podOf({ threadId })
      const exposed = await args.previews.expose({
        podSessionId,
        threadId,
        userId: owner.userId,
        port,
      })
      const outcome = await args.reconciler.run({ podSessionId })
      if (outcome.kind === 'failed') throw new Error(outcome.reason)
      return exposed
    },
    routines: {
      list: async ({ threadId }) => {
        const scope = routineScopeOf(await ownerOf(threadId))
        try {
          const listed = await routineListOf({ plane: args.plane, ...scope })
          return listed.routines
        } catch (failure) {
          return routineRefused(failure)
        }
      },
      get: async ({ threadId, routineId }) => {
        const scope = routineScopeOf(await ownerOf(threadId))
        try {
          return await routineGetOf({ plane: args.plane, ...scope, routineId })
        } catch (failure) {
          return routineRefused(failure)
        }
      },
      create: async ({ threadId, stepKey, ...input }) => {
        const scope = routineScopeOf(await ownerOf(threadId))
        try {
          return await routineCreateOf({
            plane: args.plane,
            userId: scope.userId,
            receipt: receiptOf({ threadId, stepKey }),
            input: {
              ...input,
              publisher: input.publisher ?? (await publisherOfThread(threadId)),
              projectId: scope.projectId,
            },
          })
        } catch (failure) {
          return routineRefused(failure)
        }
      },
      update: async ({ threadId, stepKey, ...input }) => {
        const scope = routineScopeOf(await ownerOf(threadId))
        try {
          return await routineUpdateOf({
            plane: args.plane,
            ...scope,
            receipt: receiptOf({ threadId, stepKey }),
            input,
          })
        } catch (failure) {
          return routineRefused(failure)
        }
      },
      remove: async ({ threadId, stepKey, routineId }) => {
        const scope = routineScopeOf(await ownerOf(threadId))
        try {
          return await routineRemoveOf({
            plane: args.plane,
            ...scope,
            routineId,
            receipt: receiptOf({ threadId, stepKey }),
          })
        } catch (failure) {
          return routineRefused(failure)
        }
      },
      run: async ({ threadId, stepKey, routineId }) => {
        const scope = routineScopeOf(await ownerOf(threadId))
        try {
          return await routineRunNowOf({
            plane: args.plane,
            ...scope,
            routineId,
            receipt: receiptOf({ threadId, stepKey }),
          })
        } catch (failure) {
          return routineRefused(failure)
        }
      },
      folder: localRoutineFolderOf({
        db: args.db,
        plane: args.plane,
        routineFolders: args.routineFolders,
      }),
      kpis: localRoutineKpisOf({ db: args.db, plane: args.plane }),
      factory: localFactoryOf({ db: args.db, plane: args.plane }),
    },
    subscriptions: localSubscriptionsOf({ db: args.db, plane: args.plane }),
    gateway: {
      apiKey: async ({ threadId }) => {
        const owner = await ownerOf(threadId)
        return await gatewayKeyOf({
          rows: {
            accounts: async (userId) =>
              await args.db.orm.public.AgentAccount.where({ userId }).all(),
            active: async (userId) =>
              await args.db.orm.public.ActiveAccount.where({ userId }).all(),
          },
          cipher: args.cipher,
          userId: owner.userId,
        })
      },
      imageModel: async ({ threadId }) => {
        const owner = await ownerOf(threadId)
        const settings = await scopedSettingsOf({
          db: args.db,
          userId: owner.userId,
          projectId: owner.projectId,
        })
        return imageModelOf(settings)
      },
    },
    memory: localMemoryOf({ db: args.db, ownerOf }),
  }
}
