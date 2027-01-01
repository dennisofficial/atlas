import {
  Ctx,
  Input,
  Options,
  Router,
  Subscription,
  UseMiddlewares,
  type ProcedureOptions,
} from 'nestjs-trpc'
import {
  commandOutputInputSchema,
  commandOutputStreamSchema,
  type CommandOutputFrame,
  type CommandOutputInput,
} from '@dltech/atlas-protocol'
import { SessionMiddleware, type SessionTrpcCtx } from '../../../_module/session/session.middleware'
import { CommandOutputService } from './command-output.service'

@Router({ alias: 'commandOutput' })
@UseMiddlewares(SessionMiddleware)
export class CommandOutputRouter {
  constructor(private readonly output: CommandOutputService) {}

  @Subscription({ input: commandOutputInputSchema, output: commandOutputStreamSchema })
  watch(
    @Input() input: CommandOutputInput,
    @Ctx() ctx: SessionTrpcCtx,
    @Options() opts: ProcedureOptions,
  ): AsyncGenerator<CommandOutputFrame> {
    return this.output.watch({ userId: ctx.auth.userId, ...input, signal: opts.signal })
  }
}
