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

const weatherSchema = z.object({ city: z.string() }).strict()

class WeatherTool extends SchemaTool<typeof weatherSchema> {
  readonly name = 'weather'
  readonly description = 'Return the current weather for a city.'
  readonly effect = EToolEffect.Read
  readonly inputSchema = weatherSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(args: ToolRun<typeof weatherSchema>): Promise<ToolOutcome> {
    return {
      ok: true,
      output: { city: args.input.city, celsius: 18 },
      modelText: `18 C in ${args.input.city}`,
    }
  }
}

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: [new WeatherTool()],
})

console.log((await agent.send('What is the weather in Paris?')).status)
