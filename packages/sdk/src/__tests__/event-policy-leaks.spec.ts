import { describe, expect, test } from 'bun:test'

import type { AgentEvent } from '../events'
import { applyEventPolicy, applyEventPolicyToRows } from '../event-policy'
import { httpEventSink } from '../remote/sink'
import type { RemoteEvent } from '../remote/types'
import {
  agentOf,
  PHI,
  policy,
  postedOf,
  pumpOf,
  recorderFetch,
  rowOf,
  wrapped,
} from './event-policy-fixture'

const toolResult = (includeToolResults: false | (() => { summary: string })) =>
  wrapped(
    rowOf({
      type: 'tool-result',
      callId: 'c1',
      name: 'web_fetch',
      output: 'ordinary',
      modelText: 'ordinary',
      envelopeBody: PHI,
      envelopeLane: 'operator-said',
      envelopeSource: 'web_fetch',
      modelParts: [{ type: 'text', text: PHI }],
    }),
  )

describe('a result never carries a second copy of its payload', () => {
  for (const includeToolResults of [false, () => ({ summary: 'safe tool summary' })] as const) {
    test(`envelope body and model parts are removed when results are ${typeof includeToolResults}`, async () => {
      const body = await postedOf(toolResult(includeToolResults), {
        includeToolResults,
        includeErrorText: false,
      })
      expect(body).not.toContain(PHI)
      expect(body).toContain('"type":"tool-result"')
    })
  }
})

describe('an alternate lifecycle row never bypasses the policy', () => {
  const rows = [
    { type: 'approval-answered', callId: 'c1', decision: 'allow', editedInput: { command: PHI } },
    { type: 'tool-parked', callId: 'c1', name: 'operator_input', request: { content: PHI } },
    {
      type: 'background-shell-started',
      shellId: 's1',
      command: PHI,
      outputPath: '/tmp/shell.log',
    },
    {
      type: 'background-shell-ended',
      shellId: 's1',
      command: PHI,
      status: 'exited',
      exitCode: 0,
      output: PHI,
      droppedCharacters: 0,
      remainingCharacters: 0,
    },
    {
      type: 'background-shell-still-running',
      shellId: 's1',
      command: PHI,
      runningForMs: 1,
      silentForMs: 1,
      checkInMs: 1,
      tail: PHI,
    },
    {
      type: 'background-shell-matched',
      shellId: 's1',
      command: PHI,
      pattern: PHI,
      lines: PHI,
      matchCount: 1,
    },
    { type: 'service-started', serviceId: 'svc1', command: PHI },
    { type: 'service-ended', serviceId: 'svc1', command: PHI, status: 'exited', tail: PHI },
  ]

  for (const body of rows) {
    test(`${body.type} keeps its lifecycle fields and no command or output`, async () => {
      const posted = await postedOf(wrapped(rowOf(body)), {
        includeToolInputs: false,
        includeToolResults: false,
      })
      expect(posted).not.toContain(PHI)
      expect(posted).toContain(`"type":"${body.type}"`)
    })
  }
})

describe('a failure keeps its kind and never its message', () => {
  test('a real failed model run posts no failure text', async () => {
    const bodies: string[] = []
    const agent = agentOf({ seen: [], steps: [{ throws: new Error(PHI) }] })
    const sink = httpEventSink({
      url: 'http://app.test/events',
      streamId: 't1',
      policy: { includeErrorText: false },
      fetch: recorderFetch(bodies),
      retries: 0,
    })
    const pump = pumpOf({ agent, sink })
    await agent.send('go').catch(() => undefined)
    await pump
    await sink.close()
    expect(bodies.join('')).not.toContain(PHI)
    expect(bodies.join('')).toContain('run-failed')
  })

  for (const body of [
    { type: 'run-failed', failure: { kind: 'crashed', message: PHI } },
    {
      type: 'agent-ended',
      agentId: 'child1',
      agentType: 'worker',
      intent: 'work',
      status: 'failed',
      prose: 'ended',
      failureCause: PHI,
      failure: { kind: 'crashed', message: PHI },
      turns: 1,
      toolCalls: 0,
    },
    { type: 'turn-failed', message: PHI, modelId: 'm1' },
  ]) {
    test(`${body.type} keeps its status and neutralises its message`, async () => {
      const posted = await postedOf(wrapped(rowOf(body)), { includeErrorText: false })
      expect(posted).not.toContain(PHI)
      expect(posted).toContain('The failure was withheld.')
    })
  }

  test('a failed turn removes its nested cause object', async () => {
    const event = {
      type: 'turn-end',
      outcome: {
        status: 'failed',
        runId: 'r1',
        message: PHI,
        cause: { error: { message: PHI, cause: { text: PHI } } },
        failure: { kind: 'other', message: PHI },
      },
    } as unknown as AgentEvent
    const posted = await postedOf(event as RemoteEvent, { includeErrorText: false })
    expect(posted).not.toContain(PHI)
    expect(posted).toContain('The failure was withheld.')
  })
})

describe('a stored row is policy-filtered when it is pushed', () => {
  test('a flat tool-called row keeps no input', async () => {
    const row = rowOf({
      type: 'tool-called',
      callId: 'c1',
      name: 'bash',
      ordinal: 0,
      input: { command: PHI },
    })
    const posted = await postedOf(row as RemoteEvent, { includeToolInputs: false })
    expect(posted).not.toContain(PHI)
    expect(posted).toContain('"policy":{"input":"withheld"}')
  })

  test('a stream-error keeps its dropped count and loses its text', async () => {
    const posted = await postedOf(
      { type: 'stream-error', message: PHI, dropped: 4 },
      {
        includeErrorText: false,
      },
    )
    expect(posted).not.toContain(PHI)
    expect(posted).toContain('"dropped":4')
    expect(posted).toContain('The failure was withheld.')
  })
})

describe('the inbox copies of a message follow the user-message policy', () => {
  const rows = [
    { type: 'input-posted', inboxId: 1, kind: 'message', postedAt: 'now', text: PHI },
    {
      type: 'input-posted',
      inboxId: 1,
      kind: 'event',
      postedAt: 'now',
      event: { type: 'user-said', text: PHI },
    },
    { type: 'input-refused', inboxId: 1, reason: 'declined', text: PHI, message: { text: PHI } },
    {
      type: 'input-consumed',
      inboxId: 1,
      consumed: 'command',
      command: { name: 'go', argumentText: PHI, text: PHI },
    },
  ]

  for (const body of rows) {
    test(`${body.type} keeps its ids and no text`, () => {
      const filtered = applyEventPolicyToRows({ rows: [rowOf(body)], policy: policy })
      expect(JSON.stringify(filtered)).not.toContain(PHI)
      expect(JSON.stringify(filtered)).toContain(`"type":"${body.type}"`)
      expect(JSON.stringify(filtered)).toContain('"inboxId":1')
    })
  }
})

describe('close flushes nothing withheld', () => {
  test('a buffered chunk and tool output are dropped', async () => {
    const bodies: string[] = []
    const sink = httpEventSink({
      url: 'http://app.test/events',
      streamId: 't1',
      policy: {},
      redact: (value) => value,
      fetch: recorderFetch(bodies),
      retries: 0,
    })
    const key = { runId: 'r1', step: 1, attempt: 0 }
    for (const event of [
      { type: 'chunk', key, chunk: { type: 'tool-input-delta', callId: 'c1', text: PHI } },
      { type: 'chunk', key, chunk: { type: 'reasoning-delta', id: 'r1', text: PHI } },
      { type: 'tool-output', output: { callId: 'c1', stream: 'stdout', text: PHI } },
    ]) {
      sink.push(event as RemoteEvent)
    }
    await sink.close()
    expect(bodies.join('')).not.toContain(PHI)
    expect(applyEventPolicy({}).flush()).toEqual([])
  })
})
