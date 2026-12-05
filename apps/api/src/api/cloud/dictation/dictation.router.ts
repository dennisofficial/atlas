import {
  dictationAvailabilityInputSchema,
  dictationAvailabilityReplySchema,
  dictationTokenInputSchema,
  dictationTokenReplySchema,
  type DictationAvailabilityReply,
  type DictationTokenReply,
} from '@dltech/atlas-wire'
import { Ctx, Mutation, Query, Router, UseMiddlewares } from 'nestjs-trpc'
import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { DictationService } from './dictation.service'

@Router({ alias: 'dictation' })
@UseMiddlewares(SessionMiddleware)
export class DictationRouter {
  constructor(private readonly dictation: DictationService) {}

  @Query({ input: dictationAvailabilityInputSchema, output: dictationAvailabilityReplySchema })
  availability(@Ctx() ctx: SessionTrpcCtx): Promise<DictationAvailabilityReply> {
    return this.dictation.availability({ userId: ctx.auth.userId })
  }

  @Mutation({ input: dictationTokenInputSchema, output: dictationTokenReplySchema })
  token(@Ctx() ctx: SessionTrpcCtx): Promise<DictationTokenReply> {
    return this.dictation.token({ userId: ctx.auth.userId })
  }
}
