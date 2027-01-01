import { testRender } from '@opentui/react/test-utils'
import { describe, expect, test } from 'bun:test'

import { chainEvents, toCallId, toRunId, toThreadId } from '@dltech/atlas-core'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'

import { frameShowing } from '../../ui/__tests__/waiting'
import { teardown } from '../../ui/markdown/__tests__/harness'
import { AgentTranscriptScreen } from '../agent-transcript'
import { openSession, SESSION_ID, WITHIN } from './app-next-harness'
import { fakeSessionClient } from './fake-session-client'

const AGENT_ID = toThreadId('agent-1')

const CALL_ID = toCallId('call-build')

const RUNNING_BUILD = {
  type: 'tool-called' as const,
  callId: CALL_ID,
  name: 'bash',
  input: { command: 'bun run build' },
  ordinal: 0,
}

const until = async (holds: () => boolean): Promise<void> => {
  const deadline = Date.now() + 5_000
  while (!holds()) {
    if (Date.now() > deadline) throw new Error('the condition never held')
    await Bun.sleep(5)
  }
}

describe('the output of a running command on screen', () => {
  test('is watched under the owning session from a sub-agent transcript', async () => {
    const client = fakeSessionClient({ onAuthLost: () => undefined })
    const setup = await testRender(
      <AgentTranscriptScreen
        client={client}
        sessionId={SESSION_ID}
        agentId={AGENT_ID}
        name="builder"
        model={null}
        width={100}
        cwd="/repo"
        now={() => Date.now()}
        backLabel="main"
        message={null}
        onBack={() => undefined}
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
          bodies: [RUNNING_BUILD],
        }),
        live: true,
      })
      await frameShowing({ setup, text: '$ bun run build', within: WITHIN })

      expect(client.calls.watchCommandOutput).toEqual([{ sessionId: SESSION_ID, callId: CALL_ID }])
      client.pushCommandOutput({ callId: CALL_ID, text: 'built by the agent\n' })
      await frameShowing({ setup, text: 'built by the agent', within: WITHIN })
    } finally {
      await teardown(setup)
    }

    await until(() => client.calls.releaseCommandOutput.length === 1)
    expect(client.calls.releaseCommandOutput).toEqual(client.calls.watchCommandOutput)
  }, 30_000)

  test('is watched from the transcript of the open session', async () => {
    const mounted = await openSession()
    const { setup } = mounted

    try {
      mounted.client()?.pushEvents({
        sessionId: SESSION_ID,
        events: mintEvents({ bodies: [{ type: 'user-said', text: 'build it' }, RUNNING_BUILD] }),
        live: true,
      })
      await frameShowing({ setup, text: '$ bun run build', within: WITHIN })

      expect(mounted.client()?.calls.watchCommandOutput).toEqual([
        { sessionId: SESSION_ID, callId: CALL_ID },
      ])
      mounted.client()?.pushCommandOutput({ callId: CALL_ID, text: 'built by the session\n' })
      await frameShowing({ setup, text: 'built by the session', within: WITHIN })
    } finally {
      await teardown(setup)
    }
  }, 30_000)
})
