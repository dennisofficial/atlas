import type { AfterToolHook, RegisteredHook } from '@dltech/atlas-agent'
import {
  EStage,
  projectDirectoryOfState,
  type AfterTurn,
  type BeforeStep,
  type BeforeTurn,
  type ThreadId,
} from '@dltech/atlas-core'
import type { PluginPodContext, PodResource, PodResources } from '@dltech/atlas-plugin-sdk'

import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'
import { untilAborted } from './until-aborted'
import { messageOf } from './plugin-resource-probes'
import { appendReloadedOf, loadedValueOf } from './plugin-resource-loads'
import { RELOADED } from './plugin-resource-refresh'
import type { ResourceSync } from './plugin-resource-sync'

type Ctx = PluginPodContext

export const reloadResource = async (args: {
  ctx: Ctx
  resource: PodResource<unknown>
  directory: string
}): Promise<void> => {
  try {
    const value = await loadedValueOf({
      resource: args.resource,
      ctx: args.ctx,
      directory: args.directory,
    })
    await appendReloadedOf({
      ctx: args.ctx,
      trace: undefined,
      resource: args.resource,
      value,
      fingerprint: RELOADED,
    })
  } catch (failure) {
    args.ctx.log(`plugin resource ${args.resource.name} could not reload: ${messageOf(failure)}`)
  }
}

export const podResourcesOf = (args: {
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  ctx: () => PluginPodContext
}): PodResources => {
  const declared = args.runtime.plugins?.pod.resources ?? []
  return {
    reload: async (name) => {
      const resource = declared.find((candidate) => candidate.name === name)
      if (resource === undefined) return
      const state = await args.record.loopState({ threadId: args.threadId })
      await reloadResource({
        ctx: args.ctx(),
        resource,
        directory: projectDirectoryOfState({
          state,
          launchDirectory: args.runtime.launchDirectory,
        }),
      })
    },
  }
}

export const pluginResourcesHook = (args: { sync: ResourceSync }): RegisteredHook<BeforeTurn> => ({
  name: 'plugin-resources',
  order: { stage: EStage.Guard, nudge: 0 },
  awaited: true,
  run: async () => {
    await args.sync.turnStart()
    return {}
  },
})

export const pluginResourcesFollowHook = (args: {
  sync: ResourceSync
}): RegisteredHook<BeforeStep> => ({
  name: 'plugin-resources-follow',
  order: { stage: EStage.Guard, nudge: 0 },
  run: async ({ assembled }) => {
    args.sync.followDirectory()
    return assembled
  },
})

export const pluginResourcesClosedHook = (args: {
  sync: ResourceSync
}): RegisteredHook<AfterTurn> => ({
  name: 'plugin-resources-closed',
  order: { stage: EStage.Guard, nudge: 0 },
  awaited: true,
  run: async () => {
    args.sync.refreshInBackground()
    return {}
  },
})

export const pluginResourcesNotifiedHook = (args: { sync: ResourceSync }): AfterToolHook => ({
  name: 'plugin-resources-notified',
  order: { stage: EStage.Guard, nudge: 0 },
  awaited: true,
  run: async ({ signal }) => {
    await untilAborted({ work: args.sync.notifiedSettled(), signal })
    return {}
  },
})
