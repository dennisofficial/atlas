import {
  artifactBeginPublishInputSchema,
  artifactBeginPublishOutputSchema,
  artifactCommitPublishInputSchema,
  artifactCommitPublishOutputSchema,
  artifactCreateInputSchema,
  artifactCreateOutputSchema,
  artifactDataDeleteOutputSchema,
  artifactDataGetOutputSchema,
  artifactDataKeyInputSchema,
  artifactDataListInputSchema,
  artifactDataListOutputSchema,
  artifactDataSetInputSchema,
  artifactDataSetOutputSchema,
  artifactGetOutputSchema,
  artifactListOutputSchema,
  artifactSubdomainInputSchema,
  artifactSourceExportOutputSchema,
  artifactUnpublishOutputSchema,
  type ArtifactBeginPublishInput,
  type ArtifactBeginPublishOutput,
  type ArtifactCommitPublishInput,
  type ArtifactCommitPublishOutput,
  type ArtifactCreateInput,
  type ArtifactCreateOutput,
  type ArtifactDataDeleteOutput,
  type ArtifactDataGetOutput,
  type ArtifactDataKeyInput,
  type ArtifactDataListInput,
  type ArtifactDataListOutput,
  type ArtifactDataSetInput,
  type ArtifactDataSetOutput,
  type ArtifactGetOutput,
  type ArtifactListOutput,
  type ArtifactSubdomainInput,
  type ArtifactSourceExportOutput,
  type ArtifactUnpublishOutput,
} from '@dltech/atlas-wire'
import { Ctx, Input, Mutation, Query, Router, UseMiddlewares } from 'nestjs-trpc'
import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { ArtifactDataService } from './artifact-data.service'
import { ArtifactLifecycleService } from './artifact-lifecycle.service'
import { ArtifactLibraryService } from './artifact-library.service'
import { ArtifactsService } from './artifacts.service'

@Router({ alias: 'artifacts' })
export class ArtifactsRouter {
  constructor(
    private readonly artifacts: ArtifactsService,
    private readonly library: ArtifactLibraryService,
    private readonly lifecycle: ArtifactLifecycleService,
    private readonly data: ArtifactDataService,
  ) {}

  @Mutation({ input: artifactCreateInputSchema, output: artifactCreateOutputSchema })
  @UseMiddlewares(SessionMiddleware)
  create(
    @Input() input: ArtifactCreateInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ArtifactCreateOutput> {
    return this.library.create({ userId: ctx.auth.userId, name: input.name })
  }

  @Mutation({
    input: artifactBeginPublishInputSchema,
    output: artifactBeginPublishOutputSchema,
  })
  @UseMiddlewares(SessionMiddleware)
  beginPublish(
    @Input() input: ArtifactBeginPublishInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ArtifactBeginPublishOutput> {
    return this.artifacts.beginPublish({ userId: ctx.auth.userId, body: input })
  }

  @Mutation({
    input: artifactCommitPublishInputSchema,
    output: artifactCommitPublishOutputSchema,
  })
  @UseMiddlewares(SessionMiddleware)
  commitPublish(
    @Input() input: ArtifactCommitPublishInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ArtifactCommitPublishOutput> {
    return this.artifacts.commitPublish({ userId: ctx.auth.userId, body: input })
  }

  @Query({ output: artifactListOutputSchema })
  @UseMiddlewares(SessionMiddleware)
  list(@Ctx() ctx: SessionTrpcCtx): Promise<ArtifactListOutput> {
    return this.library.list({ userId: ctx.auth.userId })
  }

  @Query({ input: artifactSubdomainInputSchema, output: artifactGetOutputSchema })
  @UseMiddlewares(SessionMiddleware)
  get(
    @Input() input: ArtifactSubdomainInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ArtifactGetOutput> {
    return this.library.get({ userId: ctx.auth.userId, subdomain: input.subdomain })
  }

  @Query({
    input: artifactSubdomainInputSchema,
    output: artifactSourceExportOutputSchema,
  })
  @UseMiddlewares(SessionMiddleware)
  sourceExport(
    @Input() input: ArtifactSubdomainInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ArtifactSourceExportOutput> {
    return this.library.sourceExport({ userId: ctx.auth.userId, subdomain: input.subdomain })
  }

  @Mutation({
    input: artifactSubdomainInputSchema,
    output: artifactUnpublishOutputSchema,
  })
  @UseMiddlewares(SessionMiddleware)
  unpublish(
    @Input() input: ArtifactSubdomainInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ArtifactUnpublishOutput> {
    return this.lifecycle.unpublish({ userId: ctx.auth.userId, subdomain: input.subdomain })
  }

  @Query({ input: artifactDataListInputSchema, output: artifactDataListOutputSchema })
  @UseMiddlewares(SessionMiddleware)
  dataList(
    @Input() input: ArtifactDataListInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ArtifactDataListOutput> {
    return this.data.list({
      userId: ctx.auth.userId,
      subdomain: input.subdomain,
      prefix: input.prefix,
    })
  }

  @Query({ input: artifactDataKeyInputSchema, output: artifactDataGetOutputSchema })
  @UseMiddlewares(SessionMiddleware)
  dataGet(
    @Input() input: ArtifactDataKeyInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ArtifactDataGetOutput> {
    return this.data.get({
      userId: ctx.auth.userId,
      subdomain: input.subdomain,
      key: input.key,
    })
  }

  @Mutation({ input: artifactDataSetInputSchema, output: artifactDataSetOutputSchema })
  @UseMiddlewares(SessionMiddleware)
  dataSet(
    @Input() input: ArtifactDataSetInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ArtifactDataSetOutput> {
    return this.data.set({
      userId: ctx.auth.userId,
      subdomain: input.subdomain,
      key: input.key,
      value: input.value,
    })
  }

  @Mutation({ input: artifactDataKeyInputSchema, output: artifactDataDeleteOutputSchema })
  @UseMiddlewares(SessionMiddleware)
  dataDelete(
    @Input() input: ArtifactDataKeyInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<ArtifactDataDeleteOutput> {
    return this.data.delete({
      userId: ctx.auth.userId,
      subdomain: input.subdomain,
      key: input.key,
    })
  }
}
