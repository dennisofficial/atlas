import {
  sessionBrowserGetInputSchema,
  sessionBrowserGetOutputSchema,
  sessionBrowserPutInputSchema,
  sessionBrowserSchema,
  type SessionBrowser,
  type SessionBrowserGetInput,
  type SessionBrowserGetOutput,
  type SessionBrowserPutInput,
} from '@dltech/atlas-protocol'
import { Ctx, Input, Mutation, Query, Router, UseMiddlewares } from 'nestjs-trpc'
import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { SessionBrowserService } from './session-browser.service'

@Router({ alias: 'sessionBrowser' })
@UseMiddlewares(SessionMiddleware)
export class SessionBrowserRouter {
  constructor(private readonly browsers: SessionBrowserService) {}

  @Query({ input: sessionBrowserGetInputSchema, output: sessionBrowserGetOutputSchema })
  async get(
    @Input() input: SessionBrowserGetInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<SessionBrowserGetOutput> {
    return { browser: await this.browsers.get({ userId: ctx.auth.userId, input }) }
  }

  @Mutation({ input: sessionBrowserPutInputSchema, output: sessionBrowserSchema })
  put(@Input() input: SessionBrowserPutInput, @Ctx() ctx: SessionTrpcCtx): Promise<SessionBrowser> {
    return this.browsers.put({ userId: ctx.auth.userId, input })
  }
}
