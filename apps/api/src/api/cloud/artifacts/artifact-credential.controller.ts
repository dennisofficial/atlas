import { timingSafeEqual } from 'node:crypto'

import {
  ARTIFACT_AI_CREDENTIAL_HEADER,
  EArtifactAiError,
  artifactAiCredentialRequestSchema,
  type ArtifactAiCredential,
} from '@dltech/atlas-artifacts'
import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpException,
  Inject,
  NotFoundException,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'

import { EnvService } from '../../../_core/config/env/env.service'
import { ArtifactAiCredentialError } from '../../../agent'
import { ArtifactCredentialService } from './artifact-credential.service'

const secretMatches = (args: { provided: string | undefined; expected: string }): boolean => {
  if (args.provided === undefined || args.provided.length === 0) return false
  const provided = Buffer.from(args.provided)
  const expected = Buffer.from(args.expected)
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

const httpOf = (error: ArtifactAiCredentialError): HttpException => {
  const body = { code: error.code, message: error.message }
  if (error.code === EArtifactAiError.ArtifactNotFound) return new NotFoundException(body)
  if (error.code === EArtifactAiError.Unavailable) return new ServiceUnavailableException(body)
  return new BadRequestException(body)
}

@Controller({ path: 'artifacts-host', version: '1' })
@SkipThrottle()
export class ArtifactCredentialController {
  constructor(
    @Inject(EnvService) private readonly env: Pick<EnvService, 'get'>,
    private readonly service: ArtifactCredentialService,
  ) {}

  @Post('credential')
  @HttpCode(200)
  async handleCredential(
    @Body() body: unknown,
    @Headers(ARTIFACT_AI_CREDENTIAL_HEADER) secret: string | undefined,
  ): Promise<ArtifactAiCredential> {
    this.authorize(secret)
    const parsed = artifactAiCredentialRequestSchema.safeParse(body)
    if (!parsed.success) {
      throw new BadRequestException({
        code: EArtifactAiError.Invalid,
        message: 'the ai credential request is invalid',
      })
    }
    try {
      return await this.service.handle(parsed.data)
    } catch (error) {
      if (error instanceof ArtifactAiCredentialError) throw httpOf(error)
      throw error
    }
  }

  private authorize(secret: string | undefined): void {
    const expected = this.env.get('ARTIFACTS_HOST_SECRET')
    if (expected === undefined || expected.length === 0) {
      throw new ServiceUnavailableException('artifacts host credentials are not configured')
    }
    if (!secretMatches({ provided: secret, expected })) {
      throw new UnauthorizedException({
        code: EArtifactAiError.Unauthorized,
        message: 'invalid artifacts host secret',
      })
    }
  }
}
