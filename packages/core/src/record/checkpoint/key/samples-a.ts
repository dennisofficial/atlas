import { EContextSlot } from '../../../context/slot'
import {
  ECompactionAnchor,
  EDecision,
  EOperatorInputOutcome,
  ELocationChangeCause,
  EWorktreeExit,
} from '../../../events/body'
import { EModelFallbackReason } from '../../../events/agent-body'
import { EAgentRestart } from '../../../agents/restart'
import { EAgentStart } from '../../../agents/start'
import { EAgentStatus } from '../../../agents/status'
import { EExecutionLocation } from '../../../execution/location'
import { EMcpTaskEndReason, EMcpTaskOutcome } from '../../../mcp/task'
import { EEffort } from '../../../models/effort-ladder'
import { EPodResizeNotice } from '../../../pod/pod-resize-notice'
import { EOomScope } from '../../../pod/pod-oom'
import { EResumePoint } from '../../resume-point'
import { CALL, CHILD } from './samples-args'
import type { CoreSamples } from './sample-types'

export const SAMPLES_A = {
  'user-said': { type: 'user-said', text: 'run the suite' },
  'assistant-said': { type: 'assistant-said', parts: [{ type: 'text', text: 'on it' }] },
  'tool-called': {
    type: 'tool-called',
    callId: CALL,
    name: 'read',
    input: { path: 'a' },
    ordinal: 0,
  },
  'tool-dispatched': { type: 'tool-dispatched', callId: CALL, name: 'read' },
  'tool-parked': { type: 'tool-parked', callId: CALL, name: 'read' },
  'tool-result': { type: 'tool-result', callId: CALL, name: 'read', output: 'ok', modelText: 'ok' },
  'tool-denied': { type: 'tool-denied', callId: CALL, name: 'read', reason: 'nope' },
  'approval-requested': { type: 'approval-requested', callId: CALL, reason: 'destructive' },
  'approval-answered': { type: 'approval-answered', callId: CALL, decision: EDecision.Allow },
  'context-loaded': {
    type: 'context-loaded',
    slot: EContextSlot.ProjectInstructions,
    key: '/w/CLAUDE.md',
    content: 'be brief',
  },
  nudge: { type: 'nudge', text: 'keep going', lifetimeSteps: 3 },
  'mcp-sign-in-granted': { type: 'mcp-sign-in-granted', server: 'docs' },
  'mcp-task-ended': {
    type: 'mcp-task-ended',
    server: 'docs',
    tool: 'search',
    taskId: 'task-1',
    toolCallId: CALL,
    startedAt: '2026-12-01T10:00:00.000Z',
    outcome: EMcpTaskOutcome.Completed,
    reason: EMcpTaskEndReason.Answered,
    text: 'found the page',
  },
  'sandbox-setup-reported': { type: 'sandbox-setup-reported', text: 'installed', failed: false },
  'session-archived': { type: 'session-archived', bySessionId: 'ses_2', byTitle: 'the parser' },
  'pod-ran-out-of-memory': {
    type: 'pod-ran-out-of-memory',
    incidentId: 'oom-1',
    scope: EOomScope.Pod,
    processes: 2,
    memory: { commandLimitBytes: 2_490_195_968, podBytes: 4_100_808_704 },
  },
  'pod-resize-started': { type: 'pod-resize-started', vcpus: 8, memoryGb: 32, generation: 3 },
  'pod-resized': {
    type: 'pod-resized',
    vcpus: 8,
    memoryGb: 32,
    generation: 3,
    outcome: EPodResizeNotice.Applied,
  },
  'turn-failed': { type: 'turn-failed', message: 'provider said no' },
  'loop-watch-verdict': { type: 'loop-watch-verdict', consulted: true, looping: true, steps: 4 },
  'worktree-entered': { type: 'worktree-entered', path: '/w/tree', branch: 'dennis/envelope' },
  'worktree-exited': { type: 'worktree-exited', path: '/w/tree', action: EWorktreeExit.Keep },
  'location-changed': {
    type: 'location-changed',
    from: EExecutionLocation.Host,
    to: EExecutionLocation.Cloud,
    cause: ELocationChangeCause.SandboxExpired,
  },
  'rotation-pending': {
    type: 'rotation-pending',
    agents: [{ agentId: CHILD, agentType: 'explore', intent: 'find the callers' }],
  },
  rotated: { type: 'rotated', handoff: 'the plan, the files and the branch' },
  'resume-marked': { type: 'resume-marked', point: EResumePoint.Clean, discards: [], callIds: [] },
  'command-applied': { type: 'command-applied', inboxId: 1, name: 'agent' },
  parked: {
    type: 'parked',
    reason: 'idle',
    turnRunning: false,
    childrenRunning: 0,
    shellsRunning: 0,
    servicesRunning: 0,
    clientsAttached: 0,
  },
  'operator-input-requested': {
    type: 'operator-input-requested',
    requestId: 'req-1',
    description: 'login',
    path: '/w/req',
  },
  'operator-input-resolved': {
    type: 'operator-input-resolved',
    requestId: 'req-1',
    outcome: EOperatorInputOutcome.Delivered,
  },
  'directory-changed': { type: 'directory-changed', path: '/w/next' },
  'checkout-observed': { type: 'checkout-observed', path: '/w', branch: 'main', detached: false },
  'history-compacted': {
    type: 'history-compacted',
    anchor: ECompactionAnchor.Prefix,
    fromSeq: 1,
    throughSeq: 9,
    summary: 'earlier work',
    replaced: 9,
  },
  'permission-revoked': { type: 'permission-revoked', grantId: 'grant-1' },
  'tldr-written': {
    type: 'tldr-written',
    anchorSeq: 1,
    throughSeq: 9,
    text: 'summary',
    modelId: 'fixture-model',
  },
  'agent-spawned': {
    type: 'agent-spawned',
    agentId: CHILD,
    agentType: 'explore',
    intent: 'find the callers',
    mode: EAgentStart.Fresh,
  },
  'agent-ended': {
    type: 'agent-ended',
    agentId: CHILD,
    agentType: 'explore',
    intent: 'find the callers',
    status: EAgentStatus.Finished,
    prose: 'done',
    turns: 2,
    toolCalls: 5,
  },
  'agent-restarted': {
    type: 'agent-restarted',
    agentId: CHILD,
    agentType: 'explore',
    intent: 'find the callers',
    via: EAgentRestart.Message,
  },
  'agent-model-set': {
    type: 'agent-model-set',
    agentId: CHILD,
    model: { ref: 'a/b', label: 'B', effort: EEffort.High, fast: false },
  },
  'agent-files-changed': {
    type: 'agent-files-changed',
    agentId: CHILD,
    filesChanged: { count: 2, added: 12, removed: 3 },
  },
  'agent-reported': {
    type: 'agent-reported',
    agentId: CHILD,
    agentType: 'explore',
    intent: 'find the callers',
    prose: 'three callers',
  },
  'model-fell-back': {
    type: 'model-fell-back',
    role: 'main',
    from: { ref: 'a', label: 'A' },
    to: { ref: 'b', label: 'B' },
    reason: EModelFallbackReason.ProviderNotConnected,
  },
} satisfies Partial<CoreSamples>
