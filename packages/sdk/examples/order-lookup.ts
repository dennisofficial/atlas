import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  createAgent,
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const provider = createOpenAICompatible({
  name: 'support',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  ...(process.env.MODEL_API_KEY ? { apiKey: process.env.MODEL_API_KEY } : {}),
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')

type Order = {
  number: string
  status: 'processing' | 'shipped' | 'delivered'
  placedOn: string
  carrier?: string
  tracking?: string
}

const ordersByCustomer: Record<string, readonly Order[]> = {
  cus_8812: [
    {
      number: '1042',
      status: 'shipped',
      placedOn: '2026-12-11',
      carrier: 'DHL',
      tracking: 'JD014600003128445',
    },
    { number: '1043', status: 'processing', placedOn: '2026-12-15' },
  ],
  cus_9001: [{ number: '1042', status: 'delivered', placedOn: '2026-11-02' }],
}

const findOrder = (args: { customerId: string; orderNumber: string }): Order | undefined =>
  ordersByCustomer[args.customerId]?.find((order) => order.number === args.orderNumber)

const orderLookupSchema = z.object({ orderNumber: z.string().regex(/^\d{4}$/) }).strict()

const describeOrder = (order: Order): string => {
  const shipping = order.tracking
    ? `${order.carrier} tracking ${order.tracking}`
    : 'no tracking yet'
  return `order ${order.number}: ${order.status}, placed ${order.placedOn}, ${shipping}`
}

class OrderLookupTool extends SchemaTool<typeof orderLookupSchema> {
  readonly name = 'order_lookup'
  readonly description =
    "Look up one order on the signed-in customer's account by its four-digit order number."
  readonly effect = EToolEffect.Read
  readonly inputSchema = orderLookupSchema
  override readonly pathFields = TAKES_NO_PATHS
  private readonly customerId: string

  constructor(args: { customerId: string }) {
    super()
    this.customerId = args.customerId
  }

  protected override async run(args: ToolRun<typeof orderLookupSchema>): Promise<ToolOutcome> {
    const { orderNumber } = args.input
    const order = findOrder({ customerId: this.customerId, orderNumber })
    if (order === undefined) {
      return { ok: false, reason: `No order ${orderNumber} on this account.` }
    }
    return { ok: true, output: order, modelText: describeOrder(order) }
  }
}

const customerId = process.argv[2] ?? 'cus_8812'
const question = process.argv[3] ?? 'Where is my order 1042?'
const lookup = new OrderLookupTool({ customerId })

const agent = createAgent({
  model,
  tools: [lookup],
  maxSteps: 4,
  timeoutMs: 15_000,
  systemPrompt: [
    'You answer customers of Acme Outfitters about their own orders.',
    'Call order_lookup before you state any order fact.',
    'Never guess a status, carrier, tracking number or date.',
    'If the tool reports no such order, say you cannot find it and ask about the number.',
    'Answer in at most two sentences.',
  ].join('\n'),
})

const result = await agent.send(question)

if (result.status === 'failed') throw new Error(result.message)
if (result.status !== 'completed') throw new Error(`Turn ended: ${result.status}`)

console.log(
  `${result.status}${result.stopReason ? ` (${result.stopReason})` : ''} for ${customerId}`,
)
console.log(result.text ?? '(no text)')

for (const row of await agent.history()) {
  if (row.type === 'tool-called') console.log('called', row.name, JSON.stringify(row.input))
  if (row.type === 'tool-result') {
    console.log('result', row.name, row.error?.message ?? row.modelText)
  }
}
