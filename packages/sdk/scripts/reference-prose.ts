import { codingPlugins } from './reference-prose-coding'
import { controlGroups, creatingGroups } from './reference-prose-core'
import { pluginGroups } from './reference-prose-plugins'
import { storeGroups } from './reference-prose-stores'
import { workflowGroups } from './reference-prose-workflow'
import { streamGroups } from './reference-prose-stream'
import { testingGroups } from './reference-prose-testing'
import { toolGroups } from './reference-prose-tools'
import type { ReferenceGroupProse } from './reference-prose-types'

export const referenceGroups: readonly ReferenceGroupProse[] = [
  ...creatingGroups,
  ...controlGroups,
  ...toolGroups,
  ...storeGroups,
  codingPlugins,
  ...pluginGroups,
  ...workflowGroups,
  ...testingGroups,
  ...streamGroups,
]
