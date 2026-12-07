import { EMPTY_POD, type PodSlot } from '@dltech/atlas-plugin-sdk'
import { instructionsPodOf } from '@dltech/atlas-plugin-instructions/pod'
import { mcpPod, type McpConfigPort } from '@dltech/atlas-plugin-mcp/pod'
import { skillsPodOf } from '@dltech/atlas-plugin-skills/pod'
import { webPodOf } from '@dltech/atlas-plugin-web/pod'

import type { AgentHostEnv } from './config/env'
import { instructionsPort } from './config/instructions'
import { mcpServerPort } from './config/mcp-servers'
import { skillCloudPort } from './config/skills'

export type PluginHostEnv = Pick<
  AgentHostEnv,
  'jinaApiKey' | 'databaseUrl' | 'secretsEncryptionKey'
> & { mcpConfig?: McpConfigPort }

export type ConfiguredPods = {
  mcp: PodSlot
  instructions: PodSlot
  skills: PodSlot
  web: PodSlot
}

export const EVENT_SCHEMA_PODS: ConfiguredPods = {
  mcp: EMPTY_POD,
  instructions: EMPTY_POD,
  skills: EMPTY_POD,
  web: EMPTY_POD,
}

export const configuredPodsOf = (env: PluginHostEnv): ConfiguredPods => {
  const database = { env }
  const instructions = instructionsPort(database)
  const skillCloud = skillCloudPort(database)
  return {
    mcp: mcpPod({ config: env.mcpConfig ?? mcpServerPort(env) }),
    instructions: instructionsPodOf({
      personal: async (ctx) => await instructions.personal(ctx.sessionId),
      group: async (ctx) => await instructions.group(ctx.sessionId),
      project: async (ctx) => await instructions.project(ctx.sessionId),
    }),
    skills: skillsPodOf({
      cloud: (ctx) => skillCloud.source(ctx.sessionId),
      writes: (ctx) => skillCloud.writer(ctx.sessionId),
      suggests: async (ctx) => await skillCloud.suggests(ctx.sessionId),
    }),
    web: webPodOf({ jinaKey: () => env.jinaApiKey }),
  }
}
