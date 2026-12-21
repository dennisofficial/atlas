import {
  EArtifactAiError,
  aiEnvOf,
  parseSpec,
  type ArtifactAiEnv,
  type ArtifactAiEnvRequest,
  type ArtifactSpec,
} from '@dltech/atlas-artifacts'
import { db } from '@dltech/atlas-db'
import { Inject, Injectable } from '@nestjs/common'

import { ArtifactAiCredentialError, ArtifactCredentialResolver } from '../../../agent'

const declaredOf = (raw: unknown): Record<string, string> => {
  try {
    const spec: ArtifactSpec = parseSpec(raw ?? {})
    return aiEnvOf(spec)
  } catch {
    return {}
  }
}

@Injectable()
export class ArtifactCredentialService {
  constructor(
    @Inject(ArtifactCredentialResolver) private readonly resolver: ArtifactCredentialResolver,
  ) {}

  async handle(request: ArtifactAiEnvRequest): Promise<ArtifactAiEnv> {
    const artifact = await db.orm.public.Artifact.first({ subdomain: request.subdomain })
    if (artifact === null) {
      throw new ArtifactAiCredentialError(
        EArtifactAiError.ArtifactNotFound,
        'no artifact has this subdomain',
      )
    }
    const version =
      artifact.currentVersion > 0
        ? await db.orm.public.ArtifactVersion.first({
            artifactId: artifact.id,
            version: artifact.currentVersion,
          })
        : null
    const declared = declaredOf(version?.spec)
    if (Object.keys(declared).length === 0) {
      throw new ArtifactAiCredentialError(
        EArtifactAiError.NotDeclared,
        'the artifact does not declare ai.env',
      )
    }
    return await this.resolver.env({ userId: artifact.userId, declared })
  }
}
