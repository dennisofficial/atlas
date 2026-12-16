import { anthropic } from '@ai-sdk/anthropic'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  createAgent,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const steps = ['read the schema', 'copy the rows', 'verify the copy']

const migrateSchema = z.object({ table: z.string() })

class MigrateTool extends SchemaTool<typeof migrateSchema> {
  readonly name = 'migrate'
  readonly description = 'Copy one table to the new database and report each step.'
  readonly effect = EToolEffect.Write
  readonly inputSchema = migrateSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(args: ToolRun<typeof migrateSchema>): Promise<ToolOutcome> {
    for (const step of steps) args.onOutput?.({ stream: 'stdout', text: `${step}\n` })
    return { ok: true, output: { table: args.input.table, steps: steps.length }, modelText: 'done' }
  }
}

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: [new MigrateTool()],
})

agent.on('tool-output', (event) => {
  process.stdout.write(`[${event.output.callId}] ${event.output.text}`)
})

agent.on('event', (event) => {
  if (event.event.type === 'tool-result') console.log('\nresult:', event.event.modelText)
})

console.log((await agent.send('Migrate the orders table.')).status)
