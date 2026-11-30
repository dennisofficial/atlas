import type { AfterToolHook } from '@dltech/atlas-agent'
import { EStage, cloudSettingsChangedOf, type ToolDefinition } from '@dltech/atlas-core'

import type { ResourceSync } from './plugin-resource-sync'
import { untilAborted } from './until-aborted'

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
