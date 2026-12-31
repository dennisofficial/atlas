import { useState } from 'react'

import {
  chainEvents,
  EMcpTaskOutcome,
  EMcpTaskStatus,
  EMPTY_PENDING,
  toCallId,
  toRunId,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'
import type { SessionMcpTask } from '@dltech/atlas-protocol'
import { orderedMcpTaskRows, type McpTaskStopApi } from '@dltech/atlas-session-details'
import { PodSection } from '@dltech/atlas-ui/ai/pod-section'
import { EPodState } from '@dltech/atlas-ui/ai/pod-status-chip'
import { Tabs } from '@dltech/atlas-ui/components/tabs'

import {
  POD_SECTION_SHAPE,
  POD_SECTION_SHAPES,
  POD_SERIES_WITH_DISK,
} from '../../../../../packages/ui/src/ai/pod-metrics.fixtures'
import { ETranscriptKind } from '../threads/data/transcript-kind'
import { turnsOf } from '../threads/data/transcript-turns'
import { ToolRow } from '../threads/transcript/transcript-tool-row'
import { TurnView, type TranscriptActions } from '../threads/transcript/transcript-turn'
import { sessionTranscriptOf } from './data/session-transcript'
import {
  paneValueFixture,
  shellRowFixture,
  spendFixture,
  viewModelFixture,
} from './panel/__tests__/fixture'
import { SessionBackgroundSection } from './panel/details/background-section'
import { SessionDetailsHeader } from './panel/details/header-section'
import { SessionMcpTasksSection } from './panel/details/mcp-tasks-section'
import { DetailsMotion } from './panel/details/reveal'
import { SectionHead } from './panel/details/rows'
import { ESessionPaneTab } from './panel/pane-tab'
import { PaneTabStrip } from './panel/pane-tab-strip'
import { SessionPaneProvider } from './panel/pane-value'
import { STORY_VIEW } from './panel/session-file-viewer.story-fixtures'

export default { title: 'Sessions/MCP tasks', parameters: { layout: 'fullscreen' } }

const actions: TranscriptActions = {
  rewind: null,
  summarise: null,
  resume: null,
  openChanges: null,
  openAgent: null,
  openPodSize: null,
  podStart: { phase: undefined, sandboxReason: undefined, agent37Status: undefined },
  retryWake: null,
}

const NOW = '2026-12-28T15:04:00.000Z'
const TASK: SessionMcpTask = {
  id: 'task-1',
  toolCallId: 'cubix-request',
  threadId: 'thread-1',
  server: 'cubix-hosts',
  tool: 'check_request',
  status: EMcpTaskStatus.Working,
  statusMessage: 'Waiting for approval',
  startedAt: '2026-12-28T15:01:46.000Z',
}
const shell = shellRowFixture({ name: 'bun run backup', command: 'bun run backup' })

const response = {
  [EMcpTaskOutcome.Completed]: {
    text: 'Approved. Player limit set to 24.',
    reply: 'I’ll verify that the server reports 24 player slots.',
  },
  [EMcpTaskOutcome.Failed]: {
    text: 'The approval request expired.',
    reply: 'The approval request expired, so the player limit did not change.',
  },
  [EMcpTaskOutcome.Stopped]: {
    text: '',
    reply: 'Understood. I’ll leave the player limit as it is.',
  },
  [EMcpTaskOutcome.Cancelled]: { text: '', reply: 'The server canceled the change.' },
  [EMcpTaskOutcome.Unknown]: { text: '', reply: 'I’ll check the player limit directly.' },
}

function Transcript({ outcome }: { outcome: EMcpTaskOutcome | undefined }) {
  const { toolCallId, server, tool, startedAt } = TASK
  const name = `mcp__${server}__${tool}`
  const callId = toCallId(toolCallId)
  const bodies: RecordEventBody[] = [
    { type: 'tool-called', name, callId, ordinal: 0, input: {} },
    { type: 'tool-result', name, callId, output: { status: 'working' } },
  ]
  if (outcome !== undefined) {
    bodies.push({
      type: 'mcp-task-ended',
      taskId: TASK.id,
      toolCallId,
      server,
      tool,
      startedAt,
      outcome,
      text: response[outcome].text,
    })
  }
  const text =
    outcome === undefined
      ? 'The change needs your approval in Cubix Hosts. I’ll continue when you approve it.'
      : response[outcome].reply
  bodies.push({ type: 'assistant-said', parts: [{ type: 'text', text }] })
  const events = chainEvents({
    threadId: toThreadId(TASK.threadId),
    runId: toRunId('run-1'),
    epoch: 1,
    at: NOW,
    from: undefined,
    bodies,
  })
  const {
    items: [first, ...items],
  } = sessionTranscriptOf({
    events,
    foldable: events,
    pending: EMPTY_PENDING,
    overlay: undefined,
    toolOutputs: new Map(),
    status: undefined,
    view: { ...STORY_VIEW, mcpTasks: outcome === undefined ? [TASK] : [] },
  })
  const call = first?.kind === ETranscriptKind.Tools ? first.calls[0] : undefined
  const turns = turnsOf({ items, working: false })
  return (
    <div className="flex min-h-[17rem] flex-col gap-4 rounded-xl border bg-background p-5">
      {call && <ToolRow call={call} onOpenChanges={null} />}
      {turns.map((turn) => (
        <TurnView
          key={turn.id}
          turn={turn}
          now={Date.parse(NOW)}
          userName="Dennis"
          actions={actions}
        />
      ))}
    </div>
  )
}

enum EStopDemo {
  Stopping = 'stopping',
  Failed = 'failed',
}

type Moment = { title: string; outcome?: EMcpTaskOutcome; stop?: EStopDemo; many?: boolean }

const openTasks = (many?: boolean) => {
  const startedAt = new Date(Date.now() - 134_000).toISOString()
  if (!many) return [{ ...TASK, startedAt }]
  return Array.from({ length: 12 }, (_, index) => ({
    ...TASK,
    id: `task-${index}`,
    toolCallId: `call-${index}`,
    tool: `check_request_for_game_server_configuration_change_${index}`,
    statusMessage:
      index % 2 === 0
        ? 'Waiting for approval from the server owner before applying changes to the player limit.'
        : undefined,
    startedAt,
  }))
}

function Column({ moment }: { moment: Moment }) {
  const [startedAt] = useState(() => new Date(Date.now() - 516_000).toISOString())
  const [tasks, setTasks] = useState(() =>
    moment.outcome === undefined ? openTasks(moment.many) : [],
  )
  const [fail, setFail] = useState(moment.stop === EStopDemo.Failed)
  const api: McpTaskStopApi = {
    stopMcpTask: async ({ taskId }) => {
      if (fail) {
        setFail(false)
        throw new Error('Offline')
      }
      if (moment.stop !== EStopDemo.Stopping)
        setTasks((rows) => rows.filter((task) => task.id !== taskId))
      return { stopped: true }
    },
  }
  const value = paneValueFixture({
    startedAt,
    view: viewModelFixture({
      shellRows: [shell],
      spend: spendFixture,
      mcpTaskRows: orderedMcpTaskRows(tasks),
    }),
    shellTails: { sh1: 'Uploading world backup…' },
  })
  return (
    <div className="flex w-[27rem] max-w-full min-w-0 flex-col gap-3">
      <h2 className="px-1 text-sm font-medium">{moment.title}</h2>
      {!moment.many && (
        <Transcript
          outcome={moment.outcome ?? (tasks.length === 0 ? EMcpTaskOutcome.Stopped : undefined)}
        />
      )}
      <SessionPaneProvider value={value}>
        <Tabs
          value={ESessionPaneTab.Details}
          className="min-h-[27rem] overflow-hidden rounded-xl border bg-card"
        >
          <PaneTabStrip counts={{}} />
          <DetailsMotion>
            <div data-session-details className="@container flex flex-col px-4 py-3">
              <SessionDetailsHeader />
              <section className="flex flex-col pt-5">
                <SectionHead title="Pod" />
                <PodSection
                  state={EPodState.Running}
                  shape={POD_SECTION_SHAPE}
                  shapes={POD_SECTION_SHAPES}
                  series={POD_SERIES_WITH_DISK}
                  diskGrow
                  onStop={() => undefined}
                  onResize={() => undefined}
                  onGrowDisk={() => undefined}
                />
              </section>
              <SessionBackgroundSection />
              <SessionMcpTasksSection api={api} />
            </div>
          </DetailsMotion>
        </Tabs>
      </SessionPaneProvider>
    </div>
  )
}

const flow = (moments: Moment[]) => (
  <div
    data-flow
    className="flex w-fit max-w-full flex-wrap items-start gap-6 bg-background p-6 max-md:p-3"
  >
    {moments.map((moment) => (
      <Column key={moment.title} moment={moment} />
    ))}
  </div>
)

const showOutput = ({ canvasElement }: { canvasElement: HTMLElement }) => {
  canvasElement.querySelector<HTMLButtonElement>('[data-slot="trace-collapsible-trigger"]')?.click()
}

const running = { title: 'While it runs' }
export const Running = { render: () => flow([running]) }
export const BeforeAndAfter = {
  render: () => flow([running, { title: 'When it finishes', outcome: EMcpTaskOutcome.Completed }]),
  play: showOutput,
}
export const FailedAndStopped = {
  render: () =>
    flow([
      { title: 'If it fails', outcome: EMcpTaskOutcome.Failed },
      { title: 'If you stop it', outcome: EMcpTaskOutcome.Stopped },
    ]),
  play: showOutput,
}
export const OtherEndings = {
  render: () =>
    flow([
      { title: 'Lost track', outcome: EMcpTaskOutcome.Unknown },
      { title: 'Canceled', outcome: EMcpTaskOutcome.Cancelled },
    ]),
}
export const StopFeedback = {
  render: () =>
    flow([
      { title: 'Stopping', stop: EStopDemo.Stopping },
      { title: 'If Stop fails', stop: EStopDemo.Failed },
    ]),
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => {
    for (const button of canvasElement.querySelectorAll<HTMLButtonElement>('[data-mcp-task-stop]'))
      button.click()
  },
}
export const Many = { render: () => flow([{ title: 'Long names and messages', many: true }]) }
