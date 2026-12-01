import {
  EIdentityConfirmationMethod,
  identityConfirmationConfirmedSchema,
  identityConfirmationInputSchema,
  identityConfirmationMethodsInputSchema,
  identityConfirmationMethodsSchema,
  identityConfirmationSentSchema,
  type IdentityConfirmationConfirmed,
  type IdentityConfirmationInput,
  type IdentityConfirmationMethods,
  type IdentityConfirmationSent,
} from '@dltech/atlas-wire'
import { Ctx, Input, Mutation, Query, Router, UseMiddlewares } from 'nestjs-trpc'
import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { meta } from '../../../_module/trpc/procedure-meta'
import { IdentityConfirmationService } from './identity-confirmation.service'

@Router({ alias: 'identityConfirmation' })
@UseMiddlewares(SessionMiddleware)
export class IdentityConfirmationRouter {
  constructor(private readonly confirmation: IdentityConfirmationService) {}

  @Query({
    input: identityConfirmationMethodsInputSchema,
    output: identityConfirmationMethodsSchema,
  })
  async methods(@Ctx() ctx: SessionTrpcCtx): Promise<IdentityConfirmationMethods> {
    return this.confirmation.methods({ auth: ctx.auth })
  }

  @Mutation({
    output: identityConfirmationSentSchema,
    meta: meta({ throttle: { limit: 3, ttlMs: 60_000 } }),
  })
  async sendEmailCode(@Ctx() ctx: SessionTrpcCtx): Promise<IdentityConfirmationSent> {
    await this.confirmation.sendEmailCode({ auth: ctx.auth })
    return { sent: true }
  }

  @Mutation({
    input: identityConfirmationInputSchema,
    output: identityConfirmationConfirmedSchema,
    meta: meta({ throttle: { limit: 5, ttlMs: 60_000 } }),
  })
  async confirm(
    @Input() input: IdentityConfirmationInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<IdentityConfirmationConfirmed> {
    if (input.method === EIdentityConfirmationMethod.Password) {
      await this.confirmation.confirmWithPassword({
        auth: ctx.auth,
        password: input.password,
        headers: ctx.req.headers,
      })
    } else {
      await this.confirmation.confirmWithEmailCode({ auth: ctx.auth, code: input.code })
    }
    return { confirmed: true }
  }
}
