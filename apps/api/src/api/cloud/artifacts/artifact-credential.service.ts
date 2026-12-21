import {
  EArtifactAiError,
  aiCredentialsOf,
  parseSpec,
  type ArtifactAiCredential,
  type ArtifactAiCredentialRequest,
  type ArtifactSpec,
} from '@dltech/atlas-artifacts'
import { db } from '@dltech/atlas-db'
import { Inject, Injectable } from '@nestjs/common'

import { ArtifactAiCredentialError, ArtifactCredentialResolver } from '../../../agent'

const declaredOf = (raw: unknown): readonly string[] => {
  try {
    const spec: ArtifactSpec = parseSpec(raw ?? {})
    return aiCredentialsOf(spec)
  } catch {
    return []
  }
}

@Injectable()
export class ArtifactCredentialService {
  constructor(
    @Inject(ArtifactCredentialResolver) private readonly resolver: ArtifactCredentialResolver,
  ) {}

  async handle(request: ArtifactAiCredentialRequest): Promise<ArtifactAiCredential> {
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
    const userId = artifact.userId
    if (request.action === 'read') {
      return await this.resolver.read({ userId, name: request.name, declared })
    }
    if (request.action === 'refresh') {
      return await this.resolver.refresh({ userId, declared, credential: request.credential })
    }
    return await this.resolver.rotate({
      userId,
      declared,
      credential: request.credential,
      ...(request.tried === undefined ? {} : { tried: request.tried }),
    })
  }
}
