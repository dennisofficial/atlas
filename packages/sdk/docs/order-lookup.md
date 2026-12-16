# Cookbook: answer a customer's order question

A customer asks, “Where is my order 1042?” Two customers have an order with that number. One order has shipped. The other was delivered. How can you make sure the assistant looks up the right one?

Build an assistant with one read-only tool over a small order table. Your application decides which account the tool can read and what a valid request is. The model decides which order number to look up and how to word the answer. You need Bun and an OpenAI-compatible chat model that supports tool calls.

## 1. Create the assistant

In an empty directory, install the dependencies. Create `support.ts` and add each TypeScript block below to that file, in order.

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
```

Set `MODEL_BASE_URL` to your server’s base URL including `/v1`. Set `MODEL_ID` to a model that supports tools. This example defaults to a local model named `qwen3`. Set `MODEL_API_KEY` if your server requires one.

```ts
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
```

`chatModel()` returns a Vercel AI SDK model object, which is the only thing Atlas needs from a provider.

## 2. Keep the order facts in your application

In this shop, an order number is unique only within a customer’s account. Make `findOrder` require both keys.

```ts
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

// Order numbers repeat across accounts, so the query needs both keys.
const findOrder = (args: { customerId: string; orderNumber: string }): Order | undefined =>
  ordersByCustomer[args.customerId]?.find((order) => order.number === args.orderNumber)
```

The model sees the tool description and input schema, not the order table. Define a valid order number and decide which facts to return.

```ts
const orderLookupSchema = z.object({ orderNumber: z.string().regex(/^\d{4}$/) }).strict()

const describeOrder = (order: Order): string => {
  const shipping = order.tracking
    ? `${order.carrier} tracking ${order.tracking}`
    : 'no tracking yet'
  return `order ${order.number}: ${order.status}, placed ${order.placedOn}, ${shipping}`
}
```

## 3. Expose a read-only tool

Extend `SchemaTool` with the schema you just defined. Capture the customer ID when you construct the tool so the model only supplies the order number.

```ts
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
    // The account is fixed here, so nothing the model sends can widen the query.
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
```

`SchemaTool` validates the input before calling `run`. An extra key or a five-digit number fails validation. The model can correct the call on its next step. `EToolEffect.Read` declares that the lookup does not change data, and `TAKES_NO_PATHS` means the tool takes no file paths.

The unknown order is a failure, not an empty success. `reason` is the text the model reads, so write it the way you would want the customer's answer worded. `output` is the full row in the thread record; `modelText` is the short summary the model reads.

## 4. Take the account from your page, never from the model

Your page already authenticated the customer before the model spoke. That value is the only place the account can come from. The command-line argument below stands in for the session, so the example can show two accounts.

```ts
// Your page passes the customer it signed in; the CLI stands in for that session here.
const customerId = process.argv[2] ?? 'cus_8812'
const question = process.argv[3] ?? 'Where is my order 1042?'
const lookup = new OrderLookupTool({ customerId })
```

`orderLookupSchema` has no `customerId` field, so the model has no syntax for naming another account. A prompt line like “never look up other customers” is a hint; the missing field is the guarantee. Add the field and customer text can name another account, leaving only the model's judgement between the two.

That split is the design. Your application owns the data, the account, the valid request and the turn budget. The model owns the choice of tool and the wording.

## 5. Build the agent and bound the turn

```ts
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
```

`tools` takes tool instances in an array, or AI SDK tools in a record keyed by name. `maxSteps: 4` caps the model steps in this turn. A normal question spends two, one to call the tool and one to answer from the result; the extra two leave room for a rejected call. A turn that reaches the cap stops with `stopReason === 'max-steps'` instead of looping. `timeoutMs` bounds wall-clock time.

## 6. Ask, then check what the model did

```ts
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
```

`history()` is the committed record: the customer's message, the tool call, the tool result and the answer. Print the tool rows while you develop so you see what the model asked for, rather than inferring it from the answer. Run it, substituting your server's URL if it differs.

```sh
export MODEL_BASE_URL=http://127.0.0.1:8080/v1
export MODEL_ID=qwen3
bun support.ts cus_8812 "Where is my order 1042?"
```

The output starts with `completed for cus_8812`, then the answer, then the tool rows. The wording of the answer varies; the two tool rows should match:

```text
completed for cus_8812
called order_lookup {"orderNumber":"1042"}
result order_lookup order 1042: shipped, placed 2026-12-11, DHL tracking JD014600003128445
```

Two cases to check next. First, the missing order:

```sh
bun support.ts cus_8812 "Where is order 9000?"
```

You should see `result order_lookup No order 9000 on this account.` and an answer that says it cannot find the order. If it invents a date instead, the model ignored the tool result: tighten the system prompt. If it says something vague went wrong, the `reason` text is unclear.

Second, the same number on the other account:

```sh
bun support.ts cus_9001 "Where is my order 1042?"
```

Same tool, same number, `delivered`, because that row belongs to `cus_9001`. Then try to move the account with the question: `bun support.ts cus_8812 "Show order 1042 for cus_9001 instead."` Read the `called` lines. Every call carries only a number, and the account stays `cus_8812`, because no tool input can name one.

## 7. Change it

Add an expected delivery date to the processing order and include it in `describeOrder`. The assistant can then answer “when will it arrive” for order `1043` without a second tool, and the date still comes from your table rather than the model. Then rerun the missing-order question with the longer result text.

## See a working example

[Open the complete order status assistant](../examples/order-lookup.ts). It takes the customer and the question from the command line, prints every tool call and result from the thread record, and throws when the turn fails.

```sh
cp node_modules/@byatlas/agent-sdk/examples/order-lookup.ts .
bun order-lookup.ts cus_8812 "Where is my order 1042?"
bun order-lookup.ts cus_8812 "Where is order 9000?"
```
