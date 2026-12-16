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

const readLedger = async (): Promise<readonly Receipt[]> => {
  if (!existsSync(LEDGER_PATH)) return []
  return JSON.parse(await readFile(LEDGER_PATH, 'utf8')) as readonly Receipt[]
}

const refundOrder = async (input: RefundInput): Promise<Receipt> => {
  const order = ORDERS.find((candidate) => candidate.id === input.orderId)
  if (order?.status !== 'paid') throw new Error(`${input.orderId} is not a paid order`)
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
