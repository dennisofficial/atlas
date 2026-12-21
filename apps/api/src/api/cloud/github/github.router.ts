import {
  githubConnectionStateSchema,
  githubDeviceCodesSchema,
  githubDismissAppInstallNoticeInputSchema,
  githubPollConnectInputSchema,
  githubPollResultSchema,
  githubRepoTrackingInputSchema,
  githubRepoTrackingOutputSchema,
  githubTokenSchema,
  type GithubConnectionState,
  type GithubDeviceCodes,
  type GithubDismissAppInstallNoticeInput,
  type GithubPollConnectInput,
  type GithubPollResult,
  type GithubRepoTrackingInput,
  type GithubRepoTrackingOutput,
  type GithubToken,
} from '@dltech/atlas-wire'
import { Ctx, Input, Mutation, Query, Router, UseMiddlewares } from 'nestjs-trpc'
import { z } from 'zod'
import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { GithubRepoTrackingService, GithubService } from '@dltech/atlas-github'

import { GithubRedirectService } from './github-redirect.service'

@Router({ alias: 'github' })
@UseMiddlewares(SessionMiddleware)
export class GithubRouter {
  constructor(
    private readonly github: GithubService,
    private readonly redirects: GithubRedirectService,
    private readonly tracking: GithubRepoTrackingService,
  ) {}

  @Mutation({ output: z.strictObject({ url: z.string() }) })
  beginRedirect(@Ctx() ctx: SessionTrpcCtx): Promise<{ url: string }> {
    return this.redirects.begin({ userId: ctx.auth.userId })
  }

  @Mutation({ output: githubDeviceCodesSchema })
  beginConnect(): Promise<GithubDeviceCodes> {
    return this.github.beginConnect()
  }

  @Mutation({ input: githubPollConnectInputSchema, output: githubPollResultSchema })
  pollConnect(
    @Input() input: GithubPollConnectInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<GithubPollResult> {
    return this.github.pollConnect({ userId: ctx.auth.userId, deviceCode: input.deviceCode })
  }

  @Query({ output: githubConnectionStateSchema })
  get(@Ctx() ctx: SessionTrpcCtx): Promise<GithubConnectionState> {
    return this.github.read({ userId: ctx.auth.userId })
  }

  @Query({ output: githubTokenSchema })
  token(@Ctx() ctx: SessionTrpcCtx): Promise<GithubToken> {
    return this.github.readToken({ userId: ctx.auth.userId })
  }

  @Query({ input: githubRepoTrackingInputSchema, output: githubRepoTrackingOutputSchema })
  async repoTracking(
    @Input() input: GithubRepoTrackingInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<GithubRepoTrackingOutput> {
    return {
      repos: await this.tracking.trackingFor({ userId: ctx.auth.userId, repos: input.repos }),
    }
  }

  @Mutation({ input: githubDismissAppInstallNoticeInputSchema, output: z.void() })
  async dismissAppInstallNotice(
    @Input() input: GithubDismissAppInstallNoticeInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<void> {
    await this.tracking.dismiss({ userId: ctx.auth.userId, repoFullName: input.repoFullName })
  }

  @Mutation({ output: z.void() })
  async disconnect(@Ctx() ctx: SessionTrpcCtx): Promise<void> {
    await this.github.disconnect({ userId: ctx.auth.userId })
  }
}
