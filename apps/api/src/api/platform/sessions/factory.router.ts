import { Ctx, Input, Mutation, Query, Router, UseMiddlewares } from 'nestjs-trpc'
import {
  type FactoryAddJobInput,
  factoryAddJobInputSchema,
  type FactoryListInput,
  factoryListInputSchema,
  type FactoryListOutput,
  factoryListOutputSchema,
  type FactoryProjectInput,
  factoryProjectInputSchema,
  type FactoryReadInput,
  factoryReadInputSchema,
  type FactoryTurnOnInput,
  factoryTurnOnInputSchema,
  type FactoryUpdateInput,
  factoryUpdateInputSchema,
  type FactoryView,
  factoryViewSchema,
  type Routine,
  routineSchema,
} from '@dltech/atlas-protocol'
import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { FactoryService } from './factory.service'

@Router({ alias: 'factory' })
@UseMiddlewares(SessionMiddleware)
export class FactoryRouter {
  constructor(private readonly factory: FactoryService) {}

  @Query({ input: factoryListInputSchema, output: factoryListOutputSchema })
  list(@Input() input: FactoryListInput, @Ctx() ctx: SessionTrpcCtx): Promise<FactoryListOutput> {
    return this.factory.list({ userId: ctx.auth.userId, input })
  }

  @Query({ input: factoryReadInputSchema, output: factoryViewSchema })
  read(@Input() input: FactoryReadInput, @Ctx() ctx: SessionTrpcCtx): Promise<FactoryView> {
    return this.factory.read({ userId: ctx.auth.userId, input })
  }

  @Mutation({ input: factoryTurnOnInputSchema, output: factoryViewSchema })
  turnOn(@Input() input: FactoryTurnOnInput, @Ctx() ctx: SessionTrpcCtx): Promise<FactoryView> {
    return this.factory.turnOn({ userId: ctx.auth.userId, input })
  }

  @Mutation({ input: factoryProjectInputSchema, output: factoryViewSchema })
  turnOff(@Input() input: FactoryProjectInput, @Ctx() ctx: SessionTrpcCtx): Promise<FactoryView> {
    return this.factory.turnOff({ userId: ctx.auth.userId, input })
  }

  @Mutation({ input: factoryUpdateInputSchema, output: factoryViewSchema })
  update(@Input() input: FactoryUpdateInput, @Ctx() ctx: SessionTrpcCtx): Promise<FactoryView> {
    return this.factory.update({ userId: ctx.auth.userId, input })
  }

  @Mutation({ input: factoryAddJobInputSchema, output: routineSchema })
  addJob(@Input() input: FactoryAddJobInput, @Ctx() ctx: SessionTrpcCtx): Promise<Routine> {
    return this.factory.addJob({ userId: ctx.auth.userId, input })
  }
}
