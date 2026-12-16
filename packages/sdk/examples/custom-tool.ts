import { anthropic } from '@ai-sdk/anthropic'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  createAgent,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { z } from 'zod'

const weather = tool({
  description: 'Return the current weather for a city.',
  inputSchema: z.object({ city: z.string() }),
  needsApproval: true,
  execute: async ({ city }) => ({ city, celsius: 18 }),
})

const withAiSdkTool = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: { weather },
})

const asked = await withAiSdkTool.send('What is the weather in Paris?')
console.log(asked.status)
if (asked.status === 'paused') {
  const approved = await withAiSdkTool.respondToApproval({ callId: asked.callId, approved: true })
  console.log(approved.status)
}

const countSchema = z.object({ text: z.string() }).strict()

class CountTool extends SchemaTool<typeof countSchema> {
  readonly name = 'count'
  readonly description = 'Count the words in a text.'
  readonly effect = EToolEffect.Read
  readonly inputSchema = countSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(args: ToolRun<typeof countSchema>): Promise<ToolOutcome> {
    const text = args.input.text.trim()
    if (text === '') return { ok: false, reason: 'the text is empty, so it has no words' }
    const words = text.split(/\s+/).length
    return { ok: true, output: { words }, modelText: `${words} words` }
  }
}

const withFullControl = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: [new CountTool()],
})

console.log((await withFullControl.send('Count the words in this message.')).status)
