import { Ctx, Input, Mutation, Query, Router, UseMiddlewares } from 'nestjs-trpc'
import {
  type BacklogAddInput,
  backlogAddInputSchema,
  type BacklogAnswerInput,
  backlogAnswerInputSchema,
  type BacklogAnswerOutput,
  backlogAnswerOutputSchema,
  type BacklogDecisionsOutput,
  backlogDecisionsOutputSchema,
  type BacklogItemView,
  backlogItemViewSchema,
  type BacklogListInput,
  backlogListInputSchema,
  type BacklogListOutput,
  backlogListOutputSchema,
  type BacklogOutcome,
  backlogOutcomeSchema,
  type BacklogReadInput,
  backlogReadInputSchema,
  type BacklogReadOutput,
  backlogReadOutputSchema,
  type BacklogReleaseInput,
  backlogReleaseInputSchema,
  type BacklogStartInput,
  backlogStartInputSchema,
  type BacklogStartOutput,
  backlogStartOutputSchema,
  type BacklogTalkInput,
  backlogTalkInputSchema,
  type BacklogUpdateInput,
  backlogUpdateInputSchema,
} from '@dltech/atlas-protocol'
import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { BacklogService } from './backlog.service'

@Router({ alias: 'backlog' })
@UseMiddlewares(SessionMiddleware)
export class BacklogRouter {
  constructor(private readonly backlog: BacklogService) {}

  @Query({ input: backlogListInputSchema, output: backlogListOutputSchema })
  list(@Input() input: BacklogListInput, @Ctx() ctx: SessionTrpcCtx): Promise<BacklogListOutput> {
    return this.backlog.list({ userId: ctx.auth.userId, input })
  }

  @Query({ input: backlogReadInputSchema, output: backlogReadOutputSchema })
  read(@Input() input: BacklogReadInput, @Ctx() ctx: SessionTrpcCtx): Promise<BacklogReadOutput> {
    return this.backlog.read({ userId: ctx.auth.userId, input })
  }

  @Mutation({ input: backlogAddInputSchema, output: backlogItemViewSchema })
  add(@Input() input: BacklogAddInput, @Ctx() ctx: SessionTrpcCtx): Promise<BacklogItemView> {
    return this.backlog.add({ userId: ctx.auth.userId, input })
  }

  @Mutation({ input: backlogUpdateInputSchema, output: backlogOutcomeSchema })
  update(@Input() input: BacklogUpdateInput, @Ctx() ctx: SessionTrpcCtx): Promise<BacklogOutcome> {
    return this.backlog.update({ userId: ctx.auth.userId, input })
  }

  @Mutation({ input: backlogAnswerInputSchema, output: backlogAnswerOutputSchema })
  answer(
    @Input() input: BacklogAnswerInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<BacklogAnswerOutput> {
    return this.backlog.answer({ userId: ctx.auth.userId, input })
  }

  @Mutation({ input: backlogReleaseInputSchema, output: backlogOutcomeSchema })
  release(
    @Input() input: BacklogReleaseInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<BacklogOutcome> {
    return this.backlog.release({ userId: ctx.auth.userId, input })
  }

  @Mutation({ input: backlogStartInputSchema, output: backlogStartOutputSchema })
  start(
    @Input() input: BacklogStartInput,
    @Ctx() ctx: SessionTrpcCtx,
  ): Promise<BacklogStartOutput> {
    return this.backlog.start({ userId: ctx.auth.userId, input })
  }

  @Mutation({ input: backlogTalkInputSchema, output: backlogStartOutputSchema })
  talk(@Input() input: BacklogTalkInput, @Ctx() ctx: SessionTrpcCtx): Promise<BacklogStartOutput> {
    return this.backlog.talk({ userId: ctx.auth.userId, input })
  }

  @Query({ output: backlogDecisionsOutputSchema })
  decisions(@Ctx() ctx: SessionTrpcCtx): Promise<BacklogDecisionsOutput> {
    return this.backlog.decisions({ userId: ctx.auth.userId })
  }
}
