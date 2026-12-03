import { Global, Module } from '@nestjs/common'
import { ARTIFACTS_PORT } from '../../../agent'
import { EnvService } from '../../../_core/config/env/env.service'
import { ArtifactBlobStore } from './artifact-blob-store'
import { ArtifactDataService } from './artifact-data.service'
import { ArtifactLifecycleService } from './artifact-lifecycle.service'
import { ArtifactLibraryService } from './artifact-library.service'
import { ArtifactsPodService } from './artifacts-pod.service'
import { ArtifactsRouter } from './artifacts.router'
import { ArtifactsService } from './artifacts.service'
import { S3ArtifactBlobStore } from './s3-artifact-blob-store'

@Global()
@Module({
  providers: [
    ArtifactsRouter,
    ArtifactsService,
    ArtifactLibraryService,
    ArtifactLifecycleService,
    ArtifactDataService,
    ArtifactsPodService,
    {
      provide: ArtifactBlobStore,
      useFactory: (env: EnvService): ArtifactBlobStore => new S3ArtifactBlobStore({ env }),
      inject: [EnvService],
    },
    { provide: ARTIFACTS_PORT, useExisting: ArtifactsPodService },
  ],
  exports: [ARTIFACTS_PORT],
})
export class ArtifactsModule {}
