import { describe, expect, test } from 'bun:test'

import {
  ELane,
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type Event,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import { createAgent } from '../index'

const emptySchema = z.object({}).strict()

const SOURCE = 'https://example.com/page'
const BODY = 'line one\nline two'

class UntrustedFetch extends SchemaTool<typeof emptySchema> {
  readonly name = 'web_fetch'
  readonly description = 'fetch a page'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({}).strict()
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(_args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    return {
      ok: true,
      output: 'fetched',
      modelText: BODY,
      envelope: { lane: ELane.Untrusted, source: SOURCE, body: BODY },
    }
  }
}

type ToolResult = Extract<Event, { type: 'tool-result' }>

const isToolResult = (event: Event): event is ToolResult => event.type === 'tool-result'

describe('an untrusted tool result stores plain text and envelopes only on the wire', () => {
  test('the stored event holds the plain body, and the model request holds the envelope', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'web_fetch', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, tools: [new UntrustedFetch()] })
    const events: Event[] = []
    agent.on('event', (event) => events.push(event.event))

    await agent.send('go')

    const result = events.find(isToolResult)
    expect(result?.modelText).toBe(BODY)
    expect(result?.modelText).not.toContain('system-untrusted')
    expect(result?.envelopeLane).toBe(ELane.Untrusted)
    expect(result?.envelopeSource).toBe(SOURCE)
    expect(result?.envelopeBody).toBe(BODY)

    const assembled = JSON.stringify(model.requests[1]?.assembled)
    expect(assembled).toContain(`<system-untrusted source=\\"${SOURCE}\\">`)
    expect(assembled).toContain(BODY.split('\n')[0] ?? '')
  })
})
