import {
  speechAvailabilityInputSchema,
  speechAvailabilityReplySchema,
  speechSynthesizeInputSchema,
  speechSynthesizeReplySchema,
  type SpeechAvailabilityReply,
  type SpeechSynthesizeInput,
  type SpeechSynthesizeReply,
} from '@dltech/atlas-wire'
import { Ctx, Input, Mutation, Query, Router, UseMiddlewares } from 'nestjs-trpc'

import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { meta } from '../../../_module/trpc/procedure-meta'
import { SpeechService } from './speech.service'

@Router({ alias: 'speech' })
@UseMiddlewares(SessionMiddleware)
export class SpeechRouter {
  constructor(private readonly speech: SpeechService) {}

  @Query({
    input: speechAvailabilityInputSchema,
    output: speechAvailabilityReplySchema,
    meta: meta({ throttle: { limit: 240, ttlMs: 60_000 } }),
  })
  availability(@Ctx() ctx: SessionTrpcCtx): Promise<SpeechAvailabilityReply> {
    return this.speech.availability({ userId: ctx.auth.userId })
  }

  @Mutation({
    input: speechSynthesizeInputSchema,
    output: speechSynthesizeReplySchema,
    meta: meta({ throttle: { limit: 240, ttlMs: 60_000 } }),
  })
  synthesize(
    @Ctx() ctx: SessionTrpcCtx,
    @Input() input: SpeechSynthesizeInput,
  ): Promise<SpeechSynthesizeReply> {
    return this.speech.synthesize({ userId: ctx.auth.userId, text: input.text, voice: input.voice })
  }
}
