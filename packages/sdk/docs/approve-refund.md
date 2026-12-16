# Cookbook: approve a refund before it moves money

A customer asks for a refund of 4,200 cents. What if the model proposes 42,000? Let a person inspect the exact tool call before it runs. Then check the amount against the order, even if the person approved it.

Build a refund desk with Bun and an OpenAI-compatible model that supports tool calls. SQLite keeps the decision pending when the first process exits. A local JSON file holds simulated receipts. No money moves.

## 1. Describe the orders and the refund

In an empty directory, install the dependencies and create `approve-refund.ts`. Add each TypeScript block below to that file, in order. Use `ord_501` to try approval and `ord_503` to try denial.

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
```

```ts
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'

import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  ETurnStatus,
  createAgent,
  sqliteRuntime,
  type Agent,
  type TurnResult,
} from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { z } from 'zod'

const DB_PATH = process.env.REFUND_DB ?? './refunds.sqlite'
const LEDGER_PATH = process.env.LEDGER_FILE ?? './refunds.json'

const ORDERS = [
  { id: 'ord_501', customer: 'Mira Chen', totalCents: 4200, status: 'paid' },
  { id: 'ord_502', customer: 'Jonas Weber', totalCents: 1299, status: 'shipped' },
  { id: 'ord_503', customer: 'Aiko Tanaka', totalCents: 8900, status: 'paid' },
] as const

const refundSchema = z
  .object({ orderId: z.string(), cents: z.number().int().positive(), reason: z.string().min(1) })
  .strict()

type RefundInput = z.infer<typeof refundSchema>
type Receipt = RefundInput & { receiptId: string }
```

The strict schema rejects an extra field the model invents. The receipt is what support shows the customer, so it records what happened, not what the model said.

## 2. Let the order decide the amount

This shop only refunds paid orders in full. Look up the original amount before you record a receipt.

```ts
const readLedger = async (): Promise<readonly Receipt[]> => {
  if (!existsSync(LEDGER_PATH)) return []
  return JSON.parse(await readFile(LEDGER_PATH, 'utf8')) as readonly Receipt[]
}

const refundOrder = async (input: RefundInput): Promise<Receipt> => {
  const order = ORDERS.find((candidate) => candidate.id === input.orderId)
  if (order?.status !== 'paid') throw new Error(`${input.orderId} is not a paid order`)
  // The order record decides the amount, not the model's call.
  if (input.cents !== order.totalCents) {
    throw new Error(`Refund ${order.id} in full: ${order.totalCents} cents`)
  }
  const receipts = await readLedger()
  const recorded = receipts.find((receipt) => receipt.orderId === order.id)
  if (recorded) return recorded

  const receipt = { ...input, receiptId: randomUUID() }
  await writeFile(LEDGER_PATH, JSON.stringify([...receipts, receipt], null, 2))
  return receipt
}
```

For this single-writer demo, `find` returns the first receipt if the model repeats the request. The ledger simulates a payment service. It never moves money.

## 3. Ask before the tool runs

Set `needsApproval` on the tool, next to the code that spends the money. Build the tool per order so the call is scoped to the order the customer asked about.

```ts
const refundToolFor = (orderId: string) =>
  tool({
    description: 'Refund one paid order in full. Amounts are integer cents.',
    inputSchema: refundSchema,
    needsApproval: true,
    execute: async (input) => {
      if (input.orderId !== orderId) {
        throw new Error(`Thread for ${orderId} may not refund ${input.orderId}`)
      }
      return refundOrder(input)
    },
  })
```

The SDK checks the approval before it calls `execute`: the turn pauses with a call ID and nothing has run. The order check stops a confused model from refunding a second customer inside the first customer's thread. `toolApproval` on the agent covers many tools with one policy instead.

## 4. Give each order its own thread

The approval outlives the process, so store the thread on disk. Every command rebuilds the agent from the same database and the same order ID.

```ts
const provider = createOpenAICompatible({
  name: 'refunds',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')
const runtime = sqliteRuntime(DB_PATH)

const SYSTEM_PROMPT = [
  'You are the refund desk for a small shop. Orders, in JSON:',
  JSON.stringify(ORDERS),
  'A refund moves money out of the shop. A person approves it before the ledger changes.',
  'Call refund once for the order in the request, with its full amount in cents and a short reason.',
  'Then answer the customer in at most three sentences.',
  'When a refund is denied or refused, do not call refund again. Say what the customer can do next.',
].join('\n')

const threadIdFor = (orderId: string): string => `refund-${orderId}`

const agentFor = (orderId: string): Agent =>
  createAgent({
    model,
    runtime,
    threadId: threadIdFor(orderId),
    systemPrompt: SYSTEM_PROMPT,
    tools: { refund: refundToolFor(orderId) },
  })
```

`sqliteRuntime` stores the pending approval with the thread, and another process answers on the same file. The thread ID comes from the order, so no setting can point an approval at the wrong conversation.

## 5. Show the person what they are approving

Read the waiting call ID from the thread, then its input from the record. The model's prose is a summary; the `tool-called` event is what will execute.

```ts
const printPending = async (args: { agent: Agent; orderId: string }): Promise<void> => {
  const { callId } = await runtime.status(threadIdFor(args.orderId))
  if (!callId) throw new Error(`Nothing waits on ${args.orderId}`)
  const called = [...(await args.agent.history())]
    .reverse()
    .find((event) => event.type === 'tool-called' && event.callId === callId)
  console.log('call:', callId)
  if (called?.type === 'tool-called') console.log('proposed:', JSON.stringify(called.input))
  console.log(`  approve: bun approve-refund.ts approve ${args.orderId} ${callId}`)
  console.log(`  deny:    bun approve-refund.ts deny ${args.orderId} ${callId}`)
}
```

Asking the thread which call still waits means the printed commands stay correct after a second request. An approval answers one call ID with allow or deny and cannot edit the input, so a person who sees the wrong amount denies the call and asks again.

## 6. Wire the commands

If the model calls `refund`, `send()` returns `paused`. The next process calls `respondToApproval()` with the call ID and the person’s decision.

```ts
type Report = { agent: Agent; orderId: string; result: TurnResult }

const report = async (args: Report): Promise<void> => {
  console.log('status:', args.result.status)
  if (args.result.status === ETurnStatus.Failed) throw new Error(args.result.message)
  if (args.result.status !== ETurnStatus.Paused) {
    console.log(args.result.text)
    return
  }
  await printPending({ agent: args.agent, orderId: args.orderId })
}
```

Use `runtime.status()` to inspect a thread without starting a turn. Only `approve` and `deny` should answer a pending call.

```ts
const run = async (): Promise<void> => {
  const [command, orderId, callId] = process.argv.slice(2)

  if (!command) throw new Error('Use start, status, approve, deny or ledger')
  if (command === 'ledger') {
    for (const receipt of await readLedger()) console.log(JSON.stringify(receipt))
    return
  }
  if (!orderId) throw new Error(`Use ${command} <order-id>`)
  if (command === 'status') {
    const state = await runtime.status(threadIdFor(orderId))
    console.log(state.status, 'pendingInputs', state.pendingInputs, 'callId', state.callId)
    return
  }

  const agent = agentFor(orderId)
  if (command === 'start') {
    const result = await agent.send(`A customer asks for a refund of ${orderId}. Handle it.`)
    await report({ agent, orderId, result })
    return
  }
  if (command === 'approve' || command === 'deny') {
    if (!callId) throw new Error(`Use ${command} <order-id> <call-id>`)
    const result = await agent.respondToApproval({ callId, approved: command === 'approve' })
    await report({ agent, orderId, result })
    return
  }
  throw new Error('Use start, status, approve, deny or ledger')
}

try {
  await run()
} finally {
  await runtime.close()
}
```

The SDK continues the turn after either decision. If the model proposes another call, `report` prints its ID. Inspect that call separately.

## 7. Check the workflow

Run this from the tutorial directory with the settings for your server. `MODEL_BASE_URL` ends in `/v1` because the OpenAI-compatible client appends `/chat/completions`; the model must support tool calls. Set `MODEL_API_KEY` only if your server checks one.

```sh
export MODEL_BASE_URL=http://127.0.0.1:8080/v1
export MODEL_ID=qwen3
bun approve-refund.ts start ord_501
```

Look for `status: paused` and a `proposed` line. Check the order ID and amount before approving. In a second terminal, use the same settings and directory. Replace `CALL_ID` with the ID printed by `start`.

```sh
bun approve-refund.ts status ord_501
bun approve-refund.ts approve ord_501 CALL_ID
bun approve-refund.ts ledger
```

`status` prints `awaiting-approval` with the call ID. After `approve` the turn completes, the model answers the customer, and the ledger holds one receipt with `"cents":4200`. Run `start ord_501` and `approve` again: the agent may ask a second time, and the ledger still holds one receipt.

To try the denial path, run `bun approve-refund.ts start ord_503`. Use the new ID in `bun approve-refund.ts deny ord_503 CALL_ID`. Check the ledger again. It should still have only the receipt for `ord_501`.

## 8. Handle a repeated request

The SDK rejects a stale approval with `SdkApprovalError`. That protects the call, not the payment. Suppose the worker stops after the payment service accepts the refund but before the SDK records the result. A later request for the same refund can have a new call ID.

Use a stable idempotency key at the payment service. For this one-full-refund policy, derive it from the order ID. The local JSON file demonstrates the lookup with one writer only. Concurrent writes can lose receipts.

To audit an approval, read the thread: `tool-called` carries the input, `approval-requested` and `approval-answered` show the pause and the answer, then `tool-result` or `tool-denied`. See [the approval lifecycle](./events.md#the-approval-lifecycle). When workers run on separate machines, use [a shared PostgreSQL runtime](./durable.md#pick-a-backend).

## See a working example

[Open the complete refund desk](../examples/approve-refund.ts). It is the file above. Copy it into your tutorial directory and run `bun approve-refund.ts start ord_501`.
