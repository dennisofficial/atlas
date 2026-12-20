import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent, inMemoryStore, type Agent } from '../index'
import type { EventPolicy } from '../event-policy'
import type { RemoteEvent } from '../remote/types'
import type { AppendResult } from '../remote/server'
import { httpEventSink } from '../remote/sink'

import type { RecordEvent } from '@dltech/atlas-core'

export const SENTINEL = 'SENTINEL_PHI_123'

/** The reviewer's marker: it stands for PHI, and no POST body or stored row may hold it. */
export const PHI = 'ROUND3_PHI_SHOULD_STAY_IN_VM_20261220'

export const rowOf = (body: object): RecordEvent =>
  ({
    id: 'e1',
    seq: 1,
    threadId: 't1',
    runId: 'r1',
    depth: 0,
    at: '2026-12-20T00:00:00Z',
    epoch: 0,
    prevHash: 'h',
    ...body,
  }) as RecordEvent

export const wrapped = (row: RecordEvent): RemoteEvent =>
  ({ type: 'event', event: row }) as RemoteEvent

export const postedOf = async (event: RemoteEvent, policy: EventPolicy): Promise<string> => {
  const bodies: string[] = []
  const sink = httpEventSink({
    url: 'http://app.test/events',
    streamId: 't1',
    policy,
    fetch: recorderFetch(bodies),
    retries: 0,
  })
  sink.push(event)
  await sink.close()
  return bodies.join('')
}

export const INPUT_SUMMARY = { summary: 'input withheld' }

export const RESULT_SUMMARY = { summary: 'result withheld' }

export const policy: EventPolicy = {
  includeToolInputs: () => INPUT_SUMMARY,
  includeToolResults: () => RESULT_SUMMARY,
  includeErrorText: false,
}

export const tools = (seen: string[]) => ({
  read: tool({
    description: 'reads a file',
    inputSchema: z.object({ path: z.string() }),
    execute: async ({ path }): Promise<{ body: string }> => {
      seen.push(path)
      return { body: SENTINEL }
    },
  }),
  scan: tool({
    description: 'scans a file',
    inputSchema: z.object({ path: z.string() }),
    execute: async ({ path }): Promise<string> => {
      seen.push(path)
      throw new Error(`denied ${SENTINEL} for ${path}`)
    },
  }),
})

export const steps: readonly ScriptedModelStep[] = [
  {
    calls: [
      { callId: 'c1', name: 'read', input: { path: SENTINEL } },
      { callId: 'c2', name: 'scan', input: { path: `${SENTINEL}.key` } },
    ],
  },
  { text: 'done' },
]

export const agentOf = (args: { seen: string[]; steps?: readonly ScriptedModelStep[] }): Agent =>
  createAgent({
    model: new ScriptedModel([...(args.steps ?? steps)]),
    analytics: false,
    store: inMemoryStore(),
    tools: tools(args.seen),
  })

export const appendStore = () => {
  const keys = new Set<string>()
  const events: Array<{ cursor: number; event: RemoteEvent }> = []
  let cursor = 0
  const append = (batch: {
    streamId: string
    epoch?: string | undefined
    seq: number
    events: readonly RemoteEvent[]
  }): AppendResult => {
    const key = `${batch.streamId}:${batch.epoch ?? ''}:${String(batch.seq)}`
    if (keys.has(key)) return 'duplicate'
    keys.add(key)
    for (const event of batch.events) events.push({ cursor: (cursor += 1), event })
    return { stored: true, cursor }
  }
  return { append, events: () => events }
}

export const recorderFetch = (
  bodies: string[],
  handler?: (request: Request) => Promise<Response>,
): typeof fetch =>
  Object.assign(
    async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const body = String(init?.body)
      bodies.push(body)
      if (handler === undefined) return new Response(null, { status: 204 })
      const request = input instanceof Request ? input : new Request(String(input), init)
      return handler(request)
    },
    { preconnect: (_url: string | URL): void => undefined },
  )

export const pumpOf = (args: { agent: Agent; sink: { push(event: RemoteEvent): void } }) => {
  const done = (async () => {
    for await (const event of args.agent.events()) {
      args.sink.push(event as unknown as RemoteEvent)
      if (event.type === 'turn-end') return
    }
  })()
  return done
}

export const textsIn = (value: unknown): string => JSON.stringify(value)
