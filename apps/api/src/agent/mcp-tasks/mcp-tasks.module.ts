import { Module, type Provider } from '@nestjs/common'
import type { ControlPlane } from '@dltech/atlas-control'
import type { McpConfigPort } from '@dltech/atlas-plugin-mcp/pod'
import type { LogPort } from '@dltech/atlas-observability'

import type { McpControlPort } from '../config/mcp-control'
import { ControlModule } from '../host/control.module'
import { CONTROL_PLANE, LOG, MCP_CONFIG, MCP_CONTROL } from '../host/tokens'
import { McpTaskPoller } from './poller'

const pollerProvider: Provider = {
  provide: McpTaskPoller,
  useFactory: (
    plane: ControlPlane,
    config: McpConfigPort,
    mcp: McpControlPort,
    log: LogPort,
  ): McpTaskPoller => new McpTaskPoller({ plane, config, mcp, log }),
  inject: [CONTROL_PLANE, MCP_CONFIG, MCP_CONTROL, LOG],
}

@Module({
  imports: [ControlModule],
  providers: [pollerProvider],
})
export class McpTasksModule {}
