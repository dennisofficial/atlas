import { anthropic } from '@ai-sdk/anthropic'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  TOOL_SEARCH_NAME,
  createAgent,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const orderSchema = z.object({ orderNumber: z.string() })

class OrderLookupTool extends SchemaTool<typeof orderSchema> {
  readonly name = 'order_lookup'
  readonly description = 'Look up an order by its number and return its shipping state.'
  readonly effect = EToolEffect.Read
  readonly deferred = true as const
  readonly inputSchema = orderSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(args: ToolRun<typeof orderSchema>): Promise<ToolOutcome> {
    const state = args.input.orderNumber.endsWith('0') ? 'delayed' : 'shipped'
    return { ok: true, output: { state }, modelText: `order ${args.input.orderNumber} is ${state}` }
  }
}

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: [new OrderLookupTool()],
})

agent.on('event', (event) => {
  if (event.event.type !== 'tool-result') return
  if (event.event.name !== TOOL_SEARCH_NAME) return
  console.log('tool_search made callable:', event.event.discoveredTools?.join(', '))
})

console.log((await agent.send('Where is order 1042?')).status)
