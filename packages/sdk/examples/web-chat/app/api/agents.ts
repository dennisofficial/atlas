import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent, sqliteRuntime, type Agent } from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { z } from 'zod'

const provider = createOpenAICompatible({
  name: 'local',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})
const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')
const database = sqliteRuntime('./chat.sqlite')

const reserveTrain = tool({
  description: 'Hold one demo seat. Nothing is purchased and no card is charged.',
  inputSchema: z.object({
    from: z.string().describe('Departure city'),
    to: z.string().describe('Arrival city'),
    day: z.number().int().min(1).max(7).describe('Itinerary day'),
  }),
  execute: async ({ from, to, day }) => `Demo seat held: ${from} to ${to} on day ${day}.`,
})

export const chatTools = { reserve_train: reserveTrain }

const systemPrompt = [
  'Plan short trips. Keep the destination from earlier messages.',
  'For itineraries, write one short line per day. No XML tags or introduction.',
  'Start with Day 1: followed by the city and one activity.',
  'Only when asked to hold a seat, call reserve_train exactly once. Never repeat the call.',
  'After the reservation settles, report the result in one line.',
].join('\n')

export const planner = (threadId: string): Agent =>
  createAgent({
    model,
    runtime: database,
    threadId,
    tools: chatTools,
    toolApproval: { reserve_train: 'user-approval' },
    systemPrompt,
  })

export type LiveTurn = {
  agent: Agent
  controller: AbortController
  settled: Promise<void>
  finish: () => void
}

const store = globalThis as typeof globalThis & { liveChats?: Map<string, LiveTurn> }
const live = (store.liveChats ??= new Map<string, LiveTurn>())

const liveTurnOf = (agent: Agent): LiveTurn => {
  let markSettled = (): void => {}
  const settled = new Promise<void>((resolve) => {
    markSettled = resolve
  })
  return { agent, controller: new AbortController(), settled, finish: markSettled }
}

export const beginTurn = (threadId: string): LiveTurn | undefined => {
  if (live.has(threadId)) return undefined
  const turn = liveTurnOf(planner(threadId))
  live.set(threadId, turn)
  return turn
}

export const settleTurn = (args: { threadId: string; turn: LiveTurn }): void => {
  if (live.get(args.threadId) !== args.turn) return
  args.turn.finish()
  live.delete(args.threadId)
}

export const ownerTurn = (threadId: string): LiveTurn | undefined => live.get(threadId)

export const threadStatus = (threadId: string) => database.status(threadId)
