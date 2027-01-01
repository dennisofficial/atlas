import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import {
  addBacklog,
  askBacklog,
  claimBacklog,
  listBacklog,
  readBacklog,
  releaseBacklog,
  updateBacklog,
} from './actions'
import { BACKLOG_DESCRIPTION } from './description'
import { attempted } from './outcome'
import { EBacklogAction, type BacklogInput, backlogInputSchema } from './schema'

const ACTIONS = {
  [EBacklogAction.List]: listBacklog,
  [EBacklogAction.Read]: readBacklog,
  [EBacklogAction.Add]: addBacklog,
  [EBacklogAction.Update]: updateBacklog,
  [EBacklogAction.Claim]: claimBacklog,
  [EBacklogAction.Release]: releaseBacklog,
  [EBacklogAction.Ask]: askBacklog,
}

export class BacklogTool extends SchemaTool<typeof backlogInputSchema> {
  readonly name = 'backlog'
  readonly description = BACKLOG_DESCRIPTION
  readonly effect = EToolEffect.Write
  override readonly isConcurrencySafe = (input: BacklogInput) =>
    input.action === EBacklogAction.List || input.action === EBacklogAction.Read
  readonly inputSchema = backlogInputSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({
    input,
  }: ToolRun<typeof backlogInputSchema>): Promise<ToolOutcome> {
    return attempted(() => ACTIONS[input.action]({ ctx: this.ctx, input }))
  }
}
