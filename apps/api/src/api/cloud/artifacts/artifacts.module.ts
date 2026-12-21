import { Global, Module } from '@nestjs/common'
import { db } from '@dltech/atlas-db'
import {
  ARTIFACTS_PORT,
  ArtifactCredentialResolver,
  artifactCredentialResolverOf,
} from '../../../agent'
import { SecretCipherService } from '../../../_lib/crypto/secret-cipher.service'
import { EnvService } from '../../../_core/config/env/env.service'
import { ArtifactBlobStore } from './artifact-blob-store'
import { ArtifactCredentialController } from './artifact-credential.controller'
import { ArtifactCredentialService } from './artifact-credential.service'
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
    ArtifactCredentialService,
    {
      provide: ArtifactCredentialResolver,
      useFactory: (cipher: SecretCipherService) => artifactCredentialResolverOf({ db, cipher }),
      inject: [SecretCipherService],
    },
    {
      provide: ArtifactBlobStore,
      useFactory: (env: EnvService): ArtifactBlobStore => new S3ArtifactBlobStore({ env }),
      inject: [EnvService],
    },
    { provide: ARTIFACTS_PORT, useExisting: ArtifactsPodService },
  ],
  controllers: [ArtifactCredentialController],
  exports: [ARTIFACTS_PORT],
})
export class ArtifactsModule {}
