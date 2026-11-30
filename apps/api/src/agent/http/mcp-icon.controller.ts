import { Controller, Get, Inject, Param, Res } from '@nestjs/common'

import { MCP_ICONS } from '../host/tokens'
import { ICON_FILE_PATTERN } from '../mcp-icons/icon-files'
import type { McpIconService } from '../mcp-icons/mcp-icon-service'
import type { HostReply } from './host-request'

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable'

@Controller({ path: 'mcp-icons', version: '1' })
export class McpIconController {
  constructor(@Inject(MCP_ICONS) private readonly icons: McpIconService) {}

  @Get(':file')
  async handleIcon(@Param('file') file: string, @Res() response: HostReply): Promise<void> {
    const found = ICON_FILE_PATTERN.test(file) ? await this.icons.bytesOf(file) : undefined
    if (found === undefined) {
      response.setHeader('cache-control', 'no-store')
      response.status(404)
      response.end()
      return
    }
    response.setHeader('content-type', found.mediaType)
    response.setHeader('cache-control', IMMUTABLE_CACHE)
    response.setHeader('x-content-type-options', 'nosniff')
    response.setHeader('content-security-policy', "default-src 'none'")
    response.setHeader('cross-origin-resource-policy', 'cross-origin')
    response.status(200)
    response.send(Buffer.from(found.bytes))
  }
}
