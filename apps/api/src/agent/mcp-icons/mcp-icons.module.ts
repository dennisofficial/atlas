import { Global, Module, type Provider } from '@nestjs/common'
import type { Db } from '@dltech/atlas-db'

import { BackgroundWork } from '../../_core/ports/background-work'
import { backgroundWorkProvider } from '../../_lib/background-work/background-work.providers'
import type { AgentHostEnv } from '../config/env'
import type { MediaSignerSource } from '../host/media-signer-source'
import { RuntimeModule } from '../host/runtime.module'
import { AGENT_HOST_ENV, DB, MCP_ICONS, MEDIA_SIGNER } from '../host/tokens'
import { mcpIconServiceOf } from './from-env'

const mcpIconsProvider: Provider = {
  provide: MCP_ICONS,
  useFactory: (env: AgentHostEnv, db: Db, media: MediaSignerSource, background: BackgroundWork) =>
    mcpIconServiceOf({ env, db, media: media.store, background }),
  inject: [AGENT_HOST_ENV, DB, MEDIA_SIGNER, BackgroundWork],
}

@Global()
@Module({
  imports: [RuntimeModule],
  providers: [backgroundWorkProvider(), mcpIconsProvider],
  exports: [MCP_ICONS],
})
export class McpIconsModule {}
