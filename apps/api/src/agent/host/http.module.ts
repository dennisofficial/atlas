import { Module, type Provider } from '@nestjs/common'
import { ECloudSetting, INBOX_KIND_EVENT, inboxEventPayloadOf } from '@dltech/atlas-core'
import { postInboxEntryIn } from '@dltech/atlas-control/postgres'
import type { Db } from '@dltech/atlas-db'
import type { LogPort } from '@dltech/atlas-observability'

import { notifyCloudChanged } from '../bus/cloud-change-notifier'
import type { AgentHostEnv } from '../config/env'
import { mcpOauthCallbackOf } from '../mcp-oauth/callback'
import { heldSessionsReachedBy } from '../mcp-oauth/held-sessions'
import { BrowserReturnService } from '../browser-return/service'
import { browserReturnsOf } from '../browser-return/from-env'
import { BrowserReturnController } from '../browser-return/controller'
import type { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'
import { DaemonBundleController } from '../http/daemon-bundle.controller'
import { HealthController } from '../http/health.controller'
import { McpIconController } from '../http/mcp-icon.controller'
import { McpOauthCallbackController } from '../http/mcp-oauth.controller'
import { OauthClientMetadataController } from '../http/oauth-client-metadata.controller'
import { ProjectPhotoController } from '../http/project-photo.controller'
import { CoreModule } from './core.module'
import { AGENT_HOST_ENV, BROWSER_RETURN, CIPHER, DB, LOG, MCP_OAUTH_CALLBACK } from './tokens'

const mcpOauthCallbackProvider: Provider = {
  provide: MCP_OAUTH_CALLBACK,
  useFactory: (db: Db, cipher: SecretCipher, returns: BrowserReturnService, log: LogPort) =>
    mcpOauthCallbackOf({
      db,
      cipher,
      returns,
      log,
      heldSessionsOf: (server) => heldSessionsReachedBy({ db, server }),
      onGranted: ({ sessionId }) =>
        notifyCloudChanged({
          db,
          change: { sessionId, settings: [ECloudSetting.McpServers] },
        }),
      onSignedIn: async ({ sessionId, server, pendingId }) => {
        await db.transaction(async (tx) => {
          await postInboxEntryIn({
            tx,
            sessionId,
            kind: INBOX_KIND_EVENT,
            payload: inboxEventPayloadOf({
              event: { type: 'mcp-sign-in-granted', server },
              clientId: `mcp-sign-in-granted:${pendingId}`,
            }),
            at: new Date().toISOString(),
          })
        })
      },
    }),
  inject: [DB, CIPHER, BROWSER_RETURN, LOG],
}

const browserReturnProvider: Provider = {
  provide: BROWSER_RETURN,
  useFactory: (db: Db, cipher: SecretCipher, env: AgentHostEnv) =>
    browserReturnsOf({ db, cipher, env }),
  inject: [DB, CIPHER, AGENT_HOST_ENV],
}

@Module({
  imports: [CoreModule],
  controllers: [
    HealthController,
    DaemonBundleController,
    McpOauthCallbackController,
    McpIconController,
    ProjectPhotoController,
    OauthClientMetadataController,
    BrowserReturnController,
  ],
  providers: [mcpOauthCallbackProvider, browserReturnProvider],
})
export class HttpModule {}
