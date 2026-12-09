import { describe, expect, it } from 'bun:test'

import { EAgentRestart } from '../../../agents/restart'
import type { EventDraft } from '../../../events/body'
import type { Event } from '../../../events/envelope'
import { toThreadId } from '../../../events/ids'
import { EOomScope } from '../../../pod/pod-oom'
import { EPodResizeNotice } from '../../../pod/pod-resize-notice'
import { EResumePoint } from '../../../record/resume-point'
import { shellEventContextsOf } from '../../../shells/lifecycle'
import { contextFor, log } from '../../__tests__/log-fixture'
import {
  backgroundShellAwaitingInputBlock,
  backgroundShellMatchedBlock,
  backgroundShellStillRunningBlock,
} from '../background-shell-block'
import { mcpSignInGrantedBlock } from '../mcp-sign-in-granted-block'
import { messagesFromEvents } from '../messages-from-events'
import { nudgeBlock } from '../nudge-block'
import { podOomBlock } from '../pod-oom-block'
import { podResizedBlock } from '../pod-resized-block'
import { rotationPendingBlock } from '../rotation-pending-block'
import { runEventBlock } from '../run-event-block'
import { sandboxSetupBlock } from '../sandbox-setup-block'
import { sessionArchivedBlock } from '../session-archived-block'

const MEMORY = { commandLimitBytes: 2_490_195_968, podBytes: 4_100_808_704 }

const SHELL = { shellId: 'bash_1', command: 'bun run dev' }

const NOTICE_DRAFTS: readonly EventDraft[] = [
  { type: 'user-said', text: 'go' },
  { type: 'nudge', text: 'wrap up', lifetimeSteps: 3 },
  { type: 'mcp-sign-in-granted', server: 'linear' },
  { type: 'resume-marked', point: EResumePoint.ToolInterrupted, discards: [], callIds: [] },
  { type: 'resume-marked', point: EResumePoint.Clean, discards: [], callIds: [] },
  { type: 'sandbox-setup-reported', text: 'bun install done', failed: false },
  { type: 'background-shell-started', ...SHELL, outputPath: '/tmp/shells/bash_1.log' },
  {
    type: 'background-shell-awaiting-input',
    ...SHELL,
    output: 'Password:',
    droppedCharacters: 0,
    remainingCharacters: 0,
  },
  { type: 'background-shell-matched', ...SHELL, pattern: 'ready', lines: 'ready', matchCount: 1 },
  {
    type: 'background-shell-still-running',
    ...SHELL,
    runningForMs: 600_000,
    silentForMs: 300_000,
    checkInMs: 600_000,
    tail: 'compiling',
  },
  {
    type: 'run-event',
    repo: 'github.com/dltech/atlas',
    workflowRunId: 1,
    workflow: 'Build',
    branch: 'main',
    url: 'https://github.com/dltech/atlas/actions/runs/1',
    status: 'completed',
    conclusion: 'success',
  },
  { type: 'rotation-pending', agents: [{ agentId: 'agent-1', intent: 'audit' }] },
  {
    type: 'agent-restarted',
    agentId: toThreadId('agent-1'),
    agentType: 'explore',
    intent: 'audit',
    via: EAgentRestart.Message,
  },
  {
    type: 'pod-ran-out-of-memory',
    incidentId: 'oom-1',
    scope: EOomScope.Pod,
    processes: 2,
    memory: MEMORY,
  },
  {
    type: 'pod-ran-out-of-memory',
    incidentId: 'oom-2',
    scope: EOomScope.Command,
    command: 'bun test',
    processes: 1,
    memory: MEMORY,
  },
  {
    type: 'pod-resized',
    vcpus: 8,
    memoryGb: 32,
    generation: 2,
    outcome: EPodResizeNotice.Applied,
  },
  { type: 'session-archived', bySessionId: 'ses_1', byTitle: 'Parent' },
]

function expectedNoticeTexts(events: readonly Event[]): (string | undefined)[] {
  const contexts = shellEventContextsOf(events)
  return events.map((event) => {
    const context = contexts.get(event.id)
    if (event.type === 'nudge') return nudgeBlock(event)
    if (event.type === 'mcp-sign-in-granted') return mcpSignInGrantedBlock(event)
    if (event.type === 'sandbox-setup-reported') return sandboxSetupBlock(event)
    if (event.type === 'background-shell-awaiting-input')
      return backgroundShellAwaitingInputBlock(event, context)
    if (event.type === 'background-shell-matched')
      return backgroundShellMatchedBlock(event, context)
    if (event.type === 'background-shell-still-running')
      return backgroundShellStillRunningBlock(event, context)
    if (event.type === 'run-event') return runEventBlock(event)
    if (event.type === 'rotation-pending') return rotationPendingBlock(event)
    if (event.type === 'pod-ran-out-of-memory') return podOomBlock(event)
    if (event.type === 'pod-resized') return podResizedBlock(event)
    if (event.type === 'session-archived') return sessionArchivedBlock(event)
    return undefined
  })
}

describe('messagesFromEvents over notice rows', () => {
  const events = log(NOTICE_DRAFTS)
  const result = messagesFromEvents()({ system: [], messages: [] }, contextFor({ events }))
  const rows = result.messages.slice(1)

  it('renders each notice row as one user text message from its own block, in log order', () => {
    const expected = events.flatMap((event, index) => {
      const text = expectedNoticeTexts(events)[index]
      if (text === undefined) return []
      return [{ text, origin: { eventId: event.id, seq: event.seq } }]
    })
    const resume = events.find(
      (event) => event.type === 'resume-marked' && event.point === EResumePoint.ToolInterrupted,
    )
    if (resume === undefined) throw new Error('fixture lost its interrupted resume')
    expected.splice(2, 0, {
      text: expect.stringContaining('<system-notice kind="resume">'),
      origin: { eventId: resume.id, seq: resume.seq },
    })

    expect(
      rows.map((row) => ({
        role: row.message.role,
        parts: row.message.content.length,
        text: row.message.content[0]?.type === 'text' ? row.message.content[0].text : undefined,
        origin: row.origin,
      })),
    ).toEqual(expected.map((entry) => ({ role: 'user', parts: 1, ...entry })))
  })

  it('renders no row for a clean resume, a shell start, a restart or a command-scoped OOM', () => {
    const origins = new Set(rows.map((row) => row.origin.seq))
    const silent = events.filter(
      (event) =>
        (event.type === 'resume-marked' && event.point === EResumePoint.Clean) ||
        event.type === 'background-shell-started' ||
        event.type === 'agent-restarted' ||
        (event.type === 'pod-ran-out-of-memory' && event.scope === EOomScope.Command),
    )

    expect(silent).toHaveLength(4)
    for (const event of silent) expect(origins.has(event.seq)).toBe(false)
  })
})
