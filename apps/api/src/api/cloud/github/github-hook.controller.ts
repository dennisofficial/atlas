import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UnsupportedMediaTypeException,
} from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'
import { BackgroundWork } from '../../../_core/ports/background-work'
import { SecretCipherService } from '../../../_lib/crypto/secret-cipher.service'
import { db } from '@dltech/atlas-db'
import { repoPattern } from '@dltech/atlas-github'
import { GithubDeliveryService } from '@dltech/atlas-github'
import { GithubWebhookInboxService } from '@dltech/atlas-github'
import { parseHookRepoParam } from '@dltech/atlas-github'
import { verifyGithubSignature } from '@dltech/atlas-github'
import { handleSupplementaryEvent } from '@dltech/atlas-github'
import type { GithubDeliveryOutcome } from '@dltech/atlas-github'
import type { GithubPrWebhookRequest } from './github-webhook-request'

/**
 * Per-repo webhook receiver for the realtime subscription flow: the hook URL embeds the repo so
 * the handler loads that repo's HMAC secret directly. HMAC-authenticated, caller-anonymous, but
 * not stateless — a verified delivery lands in the webhook inbox before processing, so a restart
 * loses nothing the reconcile sweep cannot replay.
 */
@Controller({ path: 'github/hooks', version: '1' })
@SkipThrottle()
export class GithubHookController {
  private readonly logger = new Logger(GithubHookController.name)

  constructor(
    private readonly deliveries: GithubDeliveryService,
    private readonly cipher: SecretCipherService,
    private readonly inbox: GithubWebhookInboxService,
    private readonly background: BackgroundWork,
  ) {}

  @Post(':repo')
  @HttpCode(200)
  async handleDelivery(
    @Req() request: GithubPrWebhookRequest,
    @Param('repo') repoParam: string,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Headers('x-github-event') event: string | undefined,
    @Headers('x-github-delivery') deliveryId: string | undefined,
    @Headers('content-type') contentType: string | undefined,
  ): Promise<{ received: boolean }> {
    const repoFullName = parseHookRepoParam({ repo: repoParam })
    if (repoFullName === null) throw new BadRequestException('hook repo must be owner/name')

    const hook = await db.orm.public.GithubRepoHook.where((hook) =>
      hook.repoFullName.ilike(repoPattern(repoFullName)),
    ).first()
    if (hook === null) throw new UnauthorizedException('no hook is registered for this repo')

    const rawBody = request.rawBody
    if (rawBody === undefined) throw new UnauthorizedException('missing github webhook body')

    const secret = this.cipher.decrypt(hook.secret)
    if (!verifyGithubSignature({ secret, rawBody, signatureHeader: signature })) {
      throw new UnauthorizedException('invalid github webhook signature')
    }
    if (event === undefined) throw new UnauthorizedException('missing github event header')
    if (contentType === undefined || !contentType.includes('application/json')) {
      throw new UnsupportedMediaTypeException('github webhook deliveries must be application/json')
    }

    const payload = JSON.parse(rawBody.toString('utf8')) as unknown
    if (deliveryId !== undefined) {
      const fresh = await this.inbox.insert({ deliveryId, event, payload })
      if (!fresh) return { received: true }
    }
    try {
      const supplementary = await handleSupplementaryEvent({
        event,
        payload,
        deliveries: this.deliveries,
      })
      const outcome: GithubDeliveryOutcome = supplementary
        ? { handled: true }
        : await this.deliveries.handle({ event, payload })
      if (outcome.followUp !== undefined) this.background.keepAlive(outcome.followUp)
      if (!outcome.handled)
        this.logger.log(`unhandled github delivery event=${event} repo=${repoFullName}`)
    } catch (failure) {
      if (deliveryId !== undefined)
        await this.inbox.markFailed({ deliveryId, error: failure }).catch(() => undefined)
      this.logger.warn(`github delivery ${deliveryId ?? 'untracked'} failed: ${String(failure)}`)
      return { received: true }
    }
    if (deliveryId !== undefined) await this.inbox.markProcessed({ deliveryId })
    return { received: true }
  }
}
