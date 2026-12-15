import { testRender } from '@opentui/react/test-utils'
import { describe, expect, test } from 'bun:test'

import { chainEvents, EAgentStart, toRunId, toThreadId } from '@dltech/atlas-core'

import { frameWhen } from '../../ui/__tests__/waiting'
import { teardown } from '../../ui/markdown/__tests__/harness'
import { AgentTranscriptScreen } from '../agent-transcript'
import { fakeSessionClient } from './fake-session-client'

const SESSION_ID = 'session-one'

const AGENT_ID = toThreadId('agent-1')

const NESTED_ID = toThreadId('agent-2')

const WITHIN = 15_000

describe('a nested spawn inside a sub-agent transcript', () => {
  test('a click on the row opens that agent', async () => {
    const client = fakeSessionClient({ onAuthLost: () => undefined })
    const opened: string[] = []
    const setup = await testRender(
      <AgentTranscriptScreen
        client={client}
        sessionId={SESSION_ID}
        agentId={AGENT_ID}
        name="builder"
        width={100}
        cwd="/repo"
        now={() => Date.now()}
        backLabel="main"
        message={null}
        onBack={() => undefined}
        onOpenAgent={(agentId) => opened.push(agentId)}
      />,
      { width: 100, height: 30 },
    )

    try {
      await setup.flush()
      client.pushEvents({
        sessionId: SESSION_ID,
        events: chainEvents({
          threadId: AGENT_ID,
          runId: toRunId('run-2'),
          epoch: 1,
          at: '2026-11-05T10:00:00.000Z',
          bodies: [
            {
              type: 'agent-spawned',
              agentId: NESTED_ID,
              agentType: 'researcher',
              intent: 'inventory the client',
              mode: EAgentStart.Fresh,
            },
          ],
        }),
        live: true,
      })

      const frame = await frameWhen({
        setup,
        holds: (text) => text.includes('inventory the client'),
        within: WITHIN,
        describe: 'the nested spawn card',
      })
      const head = frame.split('\n').findIndex((line) => line.includes('inventory the client'))
      expect(head).toBeGreaterThanOrEqual(0)
      const title = (frame.split('\n')[head] ?? '').indexOf('inventory the client')

      await setup.mockMouse.click(title + 2, head)
      await setup.flush()

      const expanded = await frameWhen({
        setup,
        holds: (text) =>
          text
            .split('\n')
            .some((line) => line.includes('inventory the client') && line.includes('researcher')),
        within: WITHIN,
        describe: 'the nested spawn row',
      })
      const lines = expanded.split('\n')
      const row = lines.findIndex(
        (line) => line.includes('inventory the client') && line.includes('researcher'),
      )
      expect(row).toBeGreaterThanOrEqual(0)
      const column = (lines[row] ?? '').indexOf('inventory the client')

      await setup.mockMouse.click(column + 2, row)
      await setup.flush()

      expect(opened).toEqual([NESTED_ID])
    } finally {
      await teardown(setup)
    }
  }, 30_000)
})
