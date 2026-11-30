import type { AfterToolHook } from '@dltech/atlas-agent'
import { EStage, cloudSettingsChangedOf, type ToolDefinition } from '@dltech/atlas-core'

import type { ResourceSync } from './plugin-resource-sync'

export const untilAborted = (args: { work: Promise<void>; signal: AbortSignal }): Promise<void> => {
  if (args.signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const handleAbort = (): void => resolve()
    args.signal.addEventListener('abort', handleAbort, { once: true })
    const handleSettled = (): void => {
      args.signal.removeEventListener('abort', handleAbort)
      resolve()
    }
    args.work.then(handleSettled, handleSettled)
  })
}

export const pluginResourcesEditedHook = (args: {
  sync: ResourceSync
  find: (name: string) => ToolDefinition | undefined
}): AfterToolHook => ({
  name: 'plugin-resources-edited',
  order: { stage: EStage.Guard, nudge: 0 },
  awaited: true,
  run: async ({ call, result, signal }) => {
    const changed = cloudSettingsChangedOf({
      tool: args.find(call.name),
      input: call.input,
      result,
    })
    if (changed.length === 0) return {}
    await untilAborted({ work: args.sync.reloadEdited(changed), signal })
    return {}
  },
})
