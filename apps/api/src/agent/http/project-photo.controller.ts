import { Controller, Get, Inject, Param, Res } from '@nestjs/common'

import { PROJECT_PHOTOS } from '../host/tokens'
import type { ProjectPhotoService } from '../project-photos/project-photo-service'
import type { HostReply } from './host-request'

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable'

@Controller({ path: 'project-photos', version: '1' })
export class ProjectPhotoController {
  constructor(@Inject(PROJECT_PHOTOS) private readonly photos: ProjectPhotoService) {}

  @Get(':file')
  async handlePhoto(@Param('file') file: string, @Res() response: HostReply): Promise<void> {
    const bytes = await this.photos.bytesOf(file)
    if (bytes === undefined) {
      response.setHeader('cache-control', 'no-store')
      response.status(404)
      response.end()
      return
    }
    response.setHeader('content-type', 'image/webp')
    response.setHeader('cache-control', IMMUTABLE_CACHE)
    response.setHeader('x-content-type-options', 'nosniff')
    response.setHeader('content-security-policy', "default-src 'none'")
    response.setHeader('cross-origin-resource-policy', 'cross-origin')
    response.status(200)
    response.send(Buffer.from(bytes))
  }
}
