import type { Plugin } from '@dltech/atlas-plugin-sdk'

import { defineSdkPlugin } from '../define-plugin'
import { agentSpawnTool } from './spawn-tool'
import type { SubAgentsPluginOptions } from './types'

export const subAgentsPlugin = (options: SubAgentsPluginOptions): Plugin =>
  defineSdkPlugin({
    name: 'sub-agents',
    tools: () => [agentSpawnTool(options)],
  })
