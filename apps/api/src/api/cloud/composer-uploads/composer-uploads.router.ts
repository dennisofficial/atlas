import {
  composerUploadDiscardInputSchema,
  composerUploadDownloadInputSchema,
  composerUploadDownloadReplySchema,
  composerUploadPresignInputSchema,
  composerUploadPresignReplySchema,
  composerUploadPreviewInputSchema,
  composerUploadPreviewReplySchema,
  type ComposerUploadDiscardInput,
  type ComposerUploadDownloadInput,
  type ComposerUploadDownloadReply,
  type ComposerUploadPresignInput,
  type ComposerUploadPresignReply,
  type ComposerUploadPreviewInput,
  type ComposerUploadPreviewReply,
} from '@dltech/atlas-wire'
import { Ctx, Input, Mutation, Query, Router, UseMiddlewares } from 'nestjs-trpc'
import { z } from 'zod'
import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { ComposerUploadsService } from './composer-uploads.service'

@Router({ alias: 'composerUploads' })
export class ComposerUploadsRouter {
  constructor(private readonly uploads: ComposerUploadsService) {}

  @Mutation({
    input: composerUploadPresignInputSchema,
    output: composerUploadPresignReplySchema,
  })
  @UseMiddlewares(SessionMiddleware)
  presign(
    @Input() input: ComposerUploadPresignInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ComposerUploadPresignReply> {
    return this.uploads.presign({ userId: ctx.auth.userId, ...input })
  }

  @Mutation({
    input: composerUploadDiscardInputSchema,
    output: z.object({ ok: z.literal(true) }),
  })
  @UseMiddlewares(SessionMiddleware)
  async discard(
    @Input() input: ComposerUploadDiscardInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<{ ok: true }> {
    await this.uploads.discard({
      userId: ctx.auth.userId,
      pathname: input.pathname,
    })
    return { ok: true }
  }

  @Query({
    input: composerUploadPreviewInputSchema,
    output: composerUploadPreviewReplySchema,
  })
  @UseMiddlewares(SessionMiddleware)
  preview(
    @Input() input: ComposerUploadPreviewInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ComposerUploadPreviewReply> {
    return this.uploads.preview({ userId: ctx.auth.userId, ...input })
  }

  @Mutation({
    input: composerUploadDownloadInputSchema,
    output: composerUploadDownloadReplySchema,
  })
  @UseMiddlewares(SessionMiddleware)
  download(
    @Input() input: ComposerUploadDownloadInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ComposerUploadDownloadReply> {
    return this.uploads.download({ userId: ctx.auth.userId, ...input })
  }
}
