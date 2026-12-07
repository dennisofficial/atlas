import { Global, Module, type Provider } from '@nestjs/common'
import type { Db } from '@dltech/atlas-db'
import { SharpImageNormalizer } from '@dltech/atlas-media/sharp'

import type { AgentHostEnv } from '../config/env'
import type { MediaSignerSource } from '../host/media-signer-source'
import { RuntimeModule } from '../host/runtime.module'
import { AGENT_HOST_ENV, DB, MEDIA_SIGNER, PROJECT_PHOTOS } from '../host/tokens'
import { ProjectPhotoService } from './project-photo-service'

const projectPhotosProvider: Provider = {
  provide: PROJECT_PHOTOS,
  useFactory: (env: AgentHostEnv, db: Db, media: MediaSignerSource) =>
    new ProjectPhotoService({
      db,
      media: media.store,
      normalizer: new SharpImageNormalizer(),
      publicUrl: env.publicUrl,
    }),
  inject: [AGENT_HOST_ENV, DB, MEDIA_SIGNER],
}

@Global()
@Module({
  imports: [RuntimeModule],
  providers: [projectPhotosProvider],
  exports: [PROJECT_PHOTOS],
})
export class ProjectPhotosModule {}
