import { afterAll, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'

import { EMPTY_PENDING, ETurnCause } from '@dltech/atlas-core'
import { ESessionConnection } from '@dltech/atlas-client/stream'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import * as threadPanel from '@/features/threads/panel/thread-panel-context'
import * as threadTranscript from '@/features/threads/thread-transcript'
import * as diagramTranscript from '../../data/use-session-diagram-transcript'
import * as paneValue from '../../panel/pane-value'
import type { SpawnFeed } from '../../threads/data/transcript-spawn-feed'
import * as agentStream from '../use-agent-stream'

const events = mintEvents({
  bodies: [
    { type: 'turn-started', turnId: 't1', cause: ETurnCause.Input },
    {
      type: 'agent-spawned',
      agentId: 'thr_child',
      agentType: 'explore',
      intent: 'vault audit',
      mode: 'fresh',
    },
  ],
})

const snapshot = {
  events,
  foldable: events,
  pending: EMPTY_PENDING,
  overlay: undefined,
  connection: ESessionConnection.Live,
  error: undefined,
}

let capturedSpawns: SpawnFeed | undefined

const spies = [
  spyOn(threadTranscript, 'ThreadTranscript').mockImplementation(
    (props: { spawns?: SpawnFeed }) => {
      capturedSpawns = props.spawns
      return null
    },
  ),
  spyOn(threadPanel, 'useThreadPanel').mockImplementation(() => ({
    openAgent: () => undefined,
  })),
  spyOn(paneValue, 'useSessionPaneValue').mockImplementation(() => ({
    sessionId: 'sess-1',
    status: undefined,
    view: { agentRows: [] },
  })),
  spyOn(agentStream, 'useAgentStream').mockImplementation(() => ({
    snapshot,
    loadOlder: async () => 0,
  })),
  spyOn(diagramTranscript, 'useDiagramRepairedTranscript').mockImplementation(
    (args: { items: unknown }) => ({ items: args.items, repairDiagram: async () => undefined }),
  ),
]

beforeAll(() => registerDom())
afterAll(async () => {
  for (const spy of spies) spy.mockRestore()
  await unregisterDom()
})
beforeEach(() => {
  capturedSpawns = undefined
})

describe('the sub-agent pane transcript', () => {
  it('passes the sub-agent spawn feed to the transcript so nested agents render', async () => {
    const { SessionAgentPanel } = await import('../session-agent-panel')

    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <SessionAgentPanel agentId="thr_parent" onClose={() => undefined} />
      </QueryClientProvider>,
    )

    expect(capturedSpawns?.spawns.map((spawn) => spawn.agentId)).toEqual(['thr_child'])
    expect(capturedSpawns?.docked.map((spawn) => spawn.agentId)).toEqual(['thr_child'])
  })
})
