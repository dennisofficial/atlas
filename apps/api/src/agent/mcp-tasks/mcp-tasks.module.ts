import { Module, type Provider } from '@nestjs/common'
import type { ControlPlane } from '@dltech/atlas-control'
import { mcpServerPort } from '../config/mcp-servers'
import type { McpConfigPort } from '@dltech/atlas-plugin-mcp/pod'
import type { LogPort } from '@dltech/atlas-observability'

import { mcpControlPort, type McpControlPort } from '../config/mcp-control'
import type { AgentHostEnv } from '../config/env'
import { ControlModule } from '../host/control.module'
import { AGENT_HOST_ENV, CONTROL_PLANE, LOG } from '../host/tokens'
import { MacLinkModule } from '../mac-link/mac-link.module'
import { MAC_LINK, type MacLink } from '../mac-link/port'
import { McpTaskPoller } from './poller'

const MCP_TASK_CONFIG = Symbol('MCP_TASK_CONFIG')

const MCP_TASK_MCP = Symbol('MCP_TASK_MCP')

const configProvider: Provider = {
  provide: MCP_TASK_CONFIG,
  useFactory: (env: AgentHostEnv): McpConfigPort => mcpServerPort(env),
  inject: [AGENT_HOST_ENV],
}

const mcpProvider: Provider = {
  provide: MCP_TASK_MCP,
  useFactory: (env: AgentHostEnv, macLink: MacLink): McpControlPort =>
    mcpControlPort({ env, macLink }),
  inject: [AGENT_HOST_ENV, MAC_LINK],
}

const pollerProvider: Provider = {
  provide: McpTaskPoller,
  useFactory: (
    plane: ControlPlane,
    config: McpConfigPort,
    mcp: McpControlPort,
    log: LogPort,
  ): McpTaskPoller => new McpTaskPoller({ plane, config, mcp, log }),
  inject: [CONTROL_PLANE, MCP_TASK_CONFIG, MCP_TASK_MCP, LOG],
}

@Module({
  imports: [ControlModule, MacLinkModule],
  providers: [configProvider, mcpProvider, pollerProvider],
})
export class McpTasksModule {}
