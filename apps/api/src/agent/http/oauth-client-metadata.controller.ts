import { readFileSync } from 'node:fs'

import { Controller, Get, Inject, Res, VERSION_NEUTRAL } from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'

import type { AgentHostEnv } from '../config/env'
import { AGENT_HOST_ENV } from '../host/tokens'
import {
  CLIENT_LOGO_PATH,
  CLIENT_METADATA_PATH,
  clientMetadataDocumentOf,
} from '../mcp-oauth/client-metadata'
import type { HostReply } from './host-request'

const PUBLIC_CACHE = 'public, max-age=300'

const ATLAS_LOGO_PNG = readFileSync(new URL('./atlas-logo.png', import.meta.url))

@Controller({ version: VERSION_NEUTRAL })
@SkipThrottle()
export class OauthClientMetadataController {
  constructor(@Inject(AGENT_HOST_ENV) private readonly env: Pick<AgentHostEnv, 'publicUrl'>) {}

  @Get(CLIENT_METADATA_PATH)
  handleClientMetadata(@Res() response: HostReply): void {
    response.status(200)
    response.setHeader('cache-control', PUBLIC_CACHE)
    response.setHeader('content-type', 'application/json')
    response.send(JSON.stringify(clientMetadataDocumentOf(this.env.publicUrl)))
  }

  @Get(CLIENT_LOGO_PATH)
  handleClientLogo(@Res() response: HostReply): void {
    response.status(200)
    response.setHeader('cache-control', PUBLIC_CACHE)
    response.setHeader('content-type', 'image/png')
    response.send(ATLAS_LOGO_PNG)
  }
}
