import { describe, expect, it } from 'bun:test'

import type { SessionCommandInput } from '@dltech/atlas-protocol'

import { requestAgentSay, requestAgentStop } from '../agent-commands'

const recordingApi = (calls: SessionCommandInput[]) => ({
  command: async (input: SessionCommandInput) => {
    calls.push(input)
    return {}
  },
})

describe('the requests to one sub-agent', () => {
  it('asks to stop it', async () => {
    const calls: SessionCommandInput[] = []
    await requestAgentStop({ api: recordingApi(calls), sessionId: 's1', agentId: 'a1' })
    expect(calls).toEqual([
      { sessionId: 's1', name: 'agent', args: { action: 'stop', agentId: 'a1' } },
    ])
  })

  it('sends it trimmed text under the client id of the send', async () => {
    const calls: SessionCommandInput[] = []
    await requestAgentSay({
      api: recordingApi(calls),
      sessionId: 's1',
      agentId: 'a1',
      text: ' skip the log ',
      clientId: 'client-1',
    })
    expect(calls).toEqual([
      {
        sessionId: 's1',
        name: 'agent',
        args: { action: 'say', agentId: 'a1', text: 'skip the log', clientId: 'client-1' },
      },
    ])
  })

  it('sends nothing for blank text', async () => {
    const calls: SessionCommandInput[] = []
    await requestAgentSay({
      api: recordingApi(calls),
      sessionId: 's1',
      agentId: 'a1',
      text: '  \n',
    })
    expect(calls).toEqual([])
  })
})
