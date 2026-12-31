import { cardedInboxIdsOf } from '@dltech/atlas-client/transcript'
import {
  chainEvents,
  EAgentStart,
  EAgentStatus,
  EShellStatus,
  pendingInputsOf,
  toRunId,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { EFeedRow, feedRowsOf } from '../threads/data/transcript-spawn-feed'
import { turnsOf } from '../threads/data/transcript-turns'
import { SpawnGroupView } from '../threads/transcript/transcript-agents'
import { TurnView, type TranscriptActions } from '../threads/transcript/transcript-turn'
import { queuedRowsOf } from './data/queued-transcript'
import { sessionTranscriptOf } from './data/session-transcript'

const meta = {
  title: 'Sessions/Endings the parent has not read',
  parameters: { layout: 'fullscreen' },
}

export default meta

const STARTED = '2026-12-31T21:20:00.000Z'

const NOW = Date.parse(STARTED) + 327_000

const ACTIONS: TranscriptActions = {
  rewind: null,
  summarise: null,
  resume: null,
  openChanges: null,
  openAgent: () => undefined,
  openPodSize: null,
  podStart: { phase: undefined, sandboxReason: undefined, agent37Status: undefined },
  retryWake: null,
}

const REVIEWS = [
  { intent: 'Review agent turn, access and safety', seconds: 248, prose: 'One server mismatch.' },
  { intent: 'Review visit actions and recording move', seconds: 268, prose: 'No findings.' },
  { intent: 'Review the AI macro import', seconds: 313, prose: 'Two findings, both minor.' },
  {
    intent: 'Review migration, data handling and rollout',
    seconds: 243,
    prose: 'Safe to roll out.',
  },
  { intent: 'Review web, phone and client UI', seconds: 300, prose: 'The empty state is missing.' },
]

const agentIdOf = (index: number) => toThreadId(`thr_${index}`)

const spawns: RecordEventBody[] = REVIEWS.map((review, index) => ({
  type: 'agent-spawned',
  agentId: agentIdOf(index),
  agentType: 'reviewer',
  intent: review.intent,
  mode: EAgentStart.Fresh,
  model: { ref: 'openai/gpt-6.1-sol', label: 'GPT-6.1 Sol' },
}))

const afterStart = (seconds: number): string =>
  new Date(Date.parse(STARTED) + seconds * 1000).toISOString()

const endings: RecordEventBody[] = REVIEWS.map((review, index) => ({
  type: 'input-posted',
  inboxId: index + 1,
  kind: 'event',
  postedAt: afterStart(review.seconds),
  event: {
    type: 'agent-ended',
    agentId: agentIdOf(index),
    agentType: 'reviewer',
    intent: review.intent,
    status: EAgentStatus.Finished,
    prose: review.prose,
    turns: 12,
    toolCalls: 40,
  },
}))

const shell: RecordEventBody[] = [
  { type: 'background-shell-started', shellId: 's1', command: 'bun test' },
  {
    type: 'input-posted',
    inboxId: 20,
    kind: 'event',
    postedAt: afterStart(95),
    event: {
      type: 'background-shell-ended',
      shellId: 's1',
      command: 'bun test',
      status: EShellStatus.Exited,
      exitCode: 1,
      output: '',
      droppedCharacters: 0,
      remainingCharacters: 0,
    },
  },
]

function Session({ bodies }: { bodies: readonly RecordEventBody[] }) {
  const events = chainEvents({
    threadId: toThreadId('thr_story'),
    runId: toRunId('run_story'),
    epoch: 1,
    at: STARTED,
    from: undefined,
    bodies,
  })
  const pending = pendingInputsOf(events)
  const { items, spawns: feed } = sessionTranscriptOf({
    events,
    foldable: events,
    pending,
    overlay: undefined,
    toolOutputs: new Map(),
    status: undefined,
    view: undefined,
  })
  const queued = queuedRowsOf({
    pending,
    events: [],
    staged: [],
    hiddenInboxIds: cardedInboxIdsOf({ agents: feed.docked, shells: feed.shells?.docked ?? [] }),
  })
  const rows = feedRowsOf({ turns: turnsOf({ items, working: true }), feed })
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6">
      {rows.map((row) =>
        row.kind === EFeedRow.Spawns ? (
          <SpawnGroupView
            key={row.id}
            groupKey={row.id}
            members={row.members}
            now={NOW}
            onOpenAgent={() => undefined}
          />
        ) : null,
      )}
      {queued.map((row) => (
        <TurnView
          key={row.id}
          turn={row.turn}
          fold={null}
          now={NOW}
          userName="Dennis"
          actions={ACTIONS}
        />
      ))}
    </div>
  )
}

export const EveryMemberFinished = {
  render: () => <Session bodies={[...spawns, ...endings]} />,
}

export const SomeStillRunning = {
  render: () => <Session bodies={[...spawns, ...endings.slice(0, 3)]} />,
}

export const FailedShell = {
  render: () => <Session bodies={[...spawns.slice(0, 2), ...endings.slice(0, 1), ...shell]} />,
}
