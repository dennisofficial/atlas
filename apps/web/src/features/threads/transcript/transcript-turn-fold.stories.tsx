import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'
import { EWorkAction, ECallState } from '@dltech/atlas-client/transcript'
import { toCallId } from '@dltech/atlas-core'

import { ETranscriptKind, type ToolCallItem, type TranscriptRow } from '../data/transcript-items'
import { toolCallItemOf } from '../data/transcript-tools'
import { turnsOf } from '../data/transcript-turns'
import { turnFoldsOf } from '../data/turn-fold'
import { ToolPictureSessionProvider } from './tool-picture-session'
import { TurnView, type TranscriptActions } from './transcript-turn'

const meta = {
  title: 'Threads/Transcript turn folds',
  parameters: { layout: 'fullscreen' },
}

export default meta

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

const at = (second: number): string => new Date(Date.UTC(2026, 11, 14, 10, 0, second)).toISOString()

const user = (id: string, text: string, second: number): TranscriptRow => ({
  kind: ETranscriptKind.User,
  id,
  text,
  at: at(second),
})

const steerUser = (id: string, text: string, second: number): TranscriptRow => ({
  kind: ETranscriptKind.User,
  id,
  text,
  steer: true,
  at: at(second),
})

const agent = (id: string, text: string, second: number, stopped = false): TranscriptRow => ({
  kind: ETranscriptKind.Agent,
  id,
  text,
  streaming: false,
  ...(stopped ? { stopped: true as const } : {}),
  at: at(second),
})

const tools = (id: string, second: number, calls: ToolCallItem[]): TranscriptRow => ({
  kind: ETranscriptKind.Tools,
  id,
  calls,
  at: at(second),
})

const shell = (
  id: string,
  label: string,
  state: EToolState = EToolState.Done,
  name = 'bash',
): ToolCallItem => ({
  id,
  name,
  kind: EToolKind.Shell,
  state,
  label,
  work: {
    action: EWorkAction.Other,
    path: null,
    running: false,
    failed: state === EToolState.Error,
    live: label,
  },
  ...(state === EToolState.Error ? { errorText: 'exit 1' } : {}),
})

function TurnList({ rows }: { rows: TranscriptRow[] }) {
  const turns = turnsOf({ items: rows, working: false })
  const folds = turnFoldsOf(turns)
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6">
      {turns.map((turn) => (
        <TurnView
          key={turn.id}
          turn={turn}
          fold={folds.get(turn.id) ?? null}
          now={0}
          userName="Dennis"
          actions={ACTIONS}
        />
      ))}
    </div>
  )
}

export const StoppedTurn = {
  render: () => (
    <TurnList
      rows={[
        user('u1', 'rename the bench project', 0),
        tools('t1', 3, [shell('c1', 'rg bench')]),
        agent('a1', 'I will rename it across the workspace.', 6),
        tools('t2', 9, [shell('c2', 'rg --files')]),
        agent('a2', 'Halfway through the rename.', 60, true),
      ]}
    />
  ),
}

export const SteeredTurn = {
  render: () => (
    <TurnList
      rows={[
        user('u1', 'add a loading state', 0),
        tools('t1', 3, [shell('c1', 'rg spinner')]),
        agent('a1', 'The spinner lands in the panel.', 8),
        steerUser('u2', 'also disable the button while it loads', 12),
        tools('t2', 15, [shell('c2', 'rg button')]),
        agent('a2', 'Disabled it while loading.', 20),
        tools('t3', 24, [shell('c3', 'bun test')]),
        agent('a3', 'Both changes are in and the tests pass.', 40),
      ]}
    />
  ),
}

export const FailureKept = {
  render: () => (
    <TurnList
      rows={[
        user('u1', 'run the migration', 0),
        tools('t1', 3, [
          shell('c1', 'bun run migrate'),
          shell('c2', 'edit schema.prisma', EToolState.Error, 'edit'),
        ]),
        agent('a1', 'The reset path needs a fresh database.', 9),
        tools('t2', 12, [shell('c3', 'dropdb atlas && createdb atlas')]),
        agent('a2', 'Recreated the database and ran the migration.', 30),
      ]}
    />
  ),
}

const request = (id: string, second: number): TranscriptRow => ({
  kind: ETranscriptKind.Request,
  id,
  text: 'Run the full test suite?',
  callId: `${id}-call`,
  prompt: 'Run the full test suite?',
  state: 'pending',
  at: at(second),
})

export const RequestAnswered = {
  render: () => (
    <TurnList
      rows={[
        user('u1', 'ship the fold labels', 0),
        tools('t1', 3, [shell('c1', 'rg worked-divider')]),
        agent('a1', 'I need to run the suite before I ship.', 7),
        tools('t2', 9, [shell('c2', 'rg formatElapsed')]),
        agent('a2', 'Formatting is shared already.', 11),
        request('r1', 14),
        tools('t3', 18, [shell('c3', 'bun test')]),
        agent('a3', 'The suite is green.', 26),
        tools('t4', 28, [shell('c4', 'gh pr create')]),
        agent('a4', 'Opened the pull request.', 40),
      ]}
    />
  ),
}

export const OnePartStaysOpen = {
  render: () => (
    <TurnList
      rows={[
        user('u1', 'what does formatElapsed do', 0),
        tools('t1', 3, [shell('c1', 'rg formatElapsed')]),
        agent('a1', 'It formats a duration in milliseconds as a short label.', 6),
      ]}
    />
  ),
}

const SHOT_HASH = 'a'.repeat(64)

const imageRead = (id: string, path: string): ToolCallItem =>
  toolCallItemOf({
    callId: toCallId(id),
    name: 'read',
    input: { path },
    output: { path, mediaType: 'image/png', width: 640, height: 360 },
    modelText: `${path} is a PNG image, 640 by 360.`,
    image: {
      kind: 'media',
      media: { hash: SHOT_HASH, mediaType: 'image/png', size: 4, width: 640, height: 360 },
    },
    state: ECallState.Ok,
    note: null,
    at: at(4),
    settledAt: at(5),
    attachments: [],
  })

export const ImageReadsFold = {
  render: () => (
    <ToolPictureSessionProvider value="ses_story">
      <TurnList
        rows={[
          user('u1', 'check the settings page', 0),
          tools('t1', 3, [shell('c1', 'bun run dev'), imageRead('c2', 'shots/before.png')]),
          agent('a1', 'The spacing is off, so I will fix it.', 8),
          tools('t2', 12, [imageRead('c3', 'shots/after.png'), shell('c4', 'bun test')]),
          agent('a2', 'Fixed the spacing.', 20),
        ]}
      />
    </ToolPictureSessionProvider>
  ),
}
