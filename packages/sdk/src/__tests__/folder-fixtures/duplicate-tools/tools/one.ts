import { EToolEffect, SchemaTool, TAKES_NO_PATHS, type ToolOutcome } from '../../../../index'
import { z } from 'zod'

const inputSchema = z.object({}).strict()

export default class ClockTool extends SchemaTool<typeof inputSchema> {
  readonly name = 'clock'
  readonly description = 'Return the word UTC.'
  readonly effect = EToolEffect.Read
  readonly inputSchema = inputSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(): Promise<ToolOutcome> {
    return { ok: true, output: 'UTC', modelText: 'UTC' }
  }
}
