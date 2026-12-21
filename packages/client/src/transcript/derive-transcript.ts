import { EBlockKind, projectDirectoryOf, type CallId, type Event } from '@dltech/atlas-core'
import { EStepEnd, type StepSignal } from '../channel'

import { coalesceBrowserRuns } from './browser-run-merge'
import { durableEntries } from './durable-entries'
import type { TranscriptEntryFold } from './entry-builders'
import {
  liveSteps,
  runKey,
  stepsOfSignalsAt,
  type Clock,
  type InFlightStep,
} from './in-flight-steps'
import { sandboxNoticeOf, type TranscriptSandbox } from './sandbox-notice'
import { persistedFailureOf } from './persisted-failure'
import { pickFailure } from './pick-failure'
import { revealedText, type RevealGate } from './reveal-gate'
import { failureDismissedForTail, latestRunFailure, type DurableRunFailure } from './run-failure'
import { modelEntries } from './model-entries'
import { liveToolRuns, settled, type LiveToolRun } from '@dltech/atlas-tool-view'
import {
  foldThoughts,
  SHIPPED_THINKING,
  toolsAboveThoughts,
  type EThinkingVisibility,
} from './thinking-fold'
import { EAuthor, EEntryKind, toolsRanEntry, type TranscriptEntry } from './transcript-model'
import { EMPTY_TRANSCRIPT, type StepFailure, type TranscriptModel } from './transcript-snapshot'
import type { TurnSpend } from './turn-spend'

const stepFailureOf = (args: {
  steps: readonly InFlightStep[]
  durable: DurableRunFailure | null
  persisted: StepFailure | null
  dismissed: boolean
  streaming: boolean
}): StepFailure | null => {
  const picked = pickFailure({
    steps: args.steps,
    durable: args.durable,
    legacy: args.persisted?.message == null ? null : { message: args.persisted.message, seq: null },
    dismissed: args.dismissed,
    streaming: args.streaming,
  })
  return picked === null
    ? null
    : { message: picked.message, failure: picked.failure, runId: picked.runId }
}

function saidInStep(args: { step: InFlightStep; reveal: RevealGate | null }): TranscriptEntry[] {
  return modelEntries({
    runs: args.step.blocks.map((block) => {
      const key = runKey({
        stepId: args.step.stepId,
        kind: block.kind,
        id: block.id,
      })
      return {
        key,
        text: revealedText({ key, text: block.text, gate: args.reveal }),
        isReasoning: block.kind === EBlockKind.Reasoning,
      }
    }),
    streaming: args.step.end === null,
    interruptedAtEnd: args.step.end === EStepEnd.Interrupted,
  })
}

function interleaved(args: {
  said: readonly TranscriptEntry[]
  runs: readonly LiveToolRun[]
}): TranscriptEntry[] {
  const entries: TranscriptEntry[] = []
  let cursor = 0

  for (const { run, precededByBlocks } of args.runs) {
    const upTo = Math.max(cursor, Math.min(precededByBlocks, args.said.length))
    entries.push(...args.said.slice(cursor, upTo), toolsRanEntry(run))
    cursor = upTo
  }

  entries.push(...args.said.slice(cursor))
  return entries
}

function entriesOfStep(args: {
  step: InFlightStep
  reveal: RevealGate | null
  directory: string
}): TranscriptEntry[] {
  return interleaved({
    said: saidInStep(args),
    runs: liveToolRuns({ calls: args.step.calls, cwd: args.directory }),
  })
}

/**
 * What a running call has printed so far, attached where the transcript can read it.
 *
 * Live output arrives on its own signal, keyed by call rather than by step — a tool runs BETWEEN
 * steps, so the step tracker has no home for it. Both sides of the transcript carry the call it
 * belongs to: a call still being dictated is a live run, and one dispatched and executing is a
 * durable run, so the attachment reads every ToolsRan entry rather than picking a side.
 */
function withLiveOutputs(
  entries: readonly TranscriptEntry[],
  outputs: ReadonlyMap<CallId, string>,
): readonly TranscriptEntry[] {
  if (outputs.size === 0) return entries

  return entries.map((entry) => {
    if (entry.kind !== EEntryKind.ToolsRan) return entry
    if (!entry.run.calls.some((call) => outputs.has(call.callId))) return entry

    return {
      ...entry,
      run: {
        ...entry.run,
        calls: entry.run.calls.map((call) => {
          const liveOutput = outputs.get(call.callId)
          return liveOutput === undefined || call.liveOutput === liveOutput
            ? call
            : { ...call, liveOutput }
        }),
      },
    }
  })
}

const NO_OUTPUTS: ReadonlyMap<CallId, string> = new Map()

function withStaleRuns(
  entries: readonly TranscriptEntry[],
  streaming: boolean,
): readonly TranscriptEntry[] {
  if (streaming) return entries

  return entries.map((entry) =>
    entry.kind === EEntryKind.ToolsRan && entry.run.calls.some((call) => !settled(call))
      ? { ...entry, interrupted: true }
      : entry,
  )
}

const liveDirectoryOf = (entries: readonly TranscriptEntry[]): string => {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]
    if (entry?.kind !== EEntryKind.ToolsRan) continue
    return entry.run.calls.at(-1)?.cwd ?? ''
  }
  return ''
}

export function assembleTranscript(args: {
  durable: readonly TranscriptEntry[]
  live: readonly InFlightStep[]
  directory?: string | undefined
  reveal?: RevealGate | null
  thinking?: EThinkingVisibility
  pendingTldr?: { anchorSeq: number; text: string } | null | undefined
  tldrStatus?: boolean | undefined
  sandbox?: TranscriptSandbox | null | undefined
  outputs?: ReadonlyMap<CallId, string> | undefined
  working?: boolean | undefined
  durableFailure?: DurableRunFailure | null | undefined
  persistedFailure?: StepFailure | null | undefined
  failureDismissed?: boolean | undefined
}): TranscriptModel {
  const reveal = args.reveal ?? null
  const pending = args.pendingTldr ?? null
  const directory = args.directory || liveDirectoryOf(args.durable)
  const streaming = args.live.some((step) => step.end === null) || args.working === true
  const ordered = toolsAboveThoughts([
    ...args.durable,
    ...args.live.flatMap((step) => entriesOfStep({ step, reveal, directory })),
  ])
  const runs = coalesceBrowserRuns(withLiveOutputs(ordered, args.outputs ?? NO_OUTPUTS))
  const entries = [
    ...foldThoughts({
      entries: withTldrStatus({
        entries: withPendingTldr({
          entries: withStaleRuns(runs, streaming),
          pending,
        }),
        enabled: args.tldrStatus ?? true,
      }),
      visibility: args.thinking ?? SHIPPED_THINKING,
    }),
    ...sandboxNoticeOf(args.sandbox ?? null),
  ]
  const failure = stepFailureOf({
    steps: args.live,
    durable: args.durableFailure ?? null,
    persisted: args.persistedFailure ?? null,
    dismissed: args.failureDismissed ?? false,
    streaming,
  })

  if (entries.length === 0 && !streaming && failure === null) {
    return EMPTY_TRANSCRIPT
  }

  return { entries, isEmpty: entries.length === 0, streaming, failure }
}

export function deriveTranscript(args: {
  events: readonly Event[]
  signals: readonly StepSignal[]
  steps?: readonly InFlightStep[] | undefined
  turns?: readonly TurnSpend[] | undefined
  reveal?: RevealGate | null
  thinking?: EThinkingVisibility
  pendingTldr?: { anchorSeq: number; text: string } | null | undefined
  tldrStatus?: boolean | undefined
  sandbox?: TranscriptSandbox | null | undefined
  outputs?: ReadonlyMap<CallId, string> | undefined
  now?: Clock | undefined
  pluginEntries?: readonly TranscriptEntryFold[] | undefined
}): TranscriptModel {
  return assembleTranscript({
    durable: durableEntries({
      events: args.events,
      turns: args.turns,
      ...(args.pluginEntries === undefined ? {} : { pluginEntries: args.pluginEntries }),
    }),
    durableFailure: latestRunFailure(args.events),
    persistedFailure: persistedFailureOf(args.events),
    failureDismissed: failureDismissedForTail(args.events),
    live: liveSteps({
      steps: args.steps ?? stepsOfSignalsAt({ signals: args.signals, now: args.now }),
      events: args.events,
    }),
    directory: projectDirectoryOf({ events: args.events, launchDirectory: '' }),
    ...(args.reveal === undefined ? {} : { reveal: args.reveal }),
    ...(args.thinking === undefined ? {} : { thinking: args.thinking }),
    ...(args.pendingTldr === undefined ? {} : { pendingTldr: args.pendingTldr }),
    ...(args.tldrStatus === undefined ? {} : { tldrStatus: args.tldrStatus }),
    ...(args.sandbox === undefined ? {} : { sandbox: args.sandbox }),
    ...(args.outputs === undefined ? {} : { outputs: args.outputs }),
  })
}

function withTldrStatus(args: {
  entries: readonly TranscriptEntry[]
  enabled: boolean
}): TranscriptEntry[] {
  if (args.enabled) return [...args.entries]

  return args.entries.map((entry) =>
    entry.kind === EEntryKind.TldrWritten && entry.status !== undefined
      ? { ...entry, status: undefined }
      : entry,
  )
}

const PENDING_TLDR_KEY = 'tldr-pending'

function withPendingTldr(args: {
  entries: readonly TranscriptEntry[]
  pending: { anchorSeq: number; text: string } | null
}): TranscriptEntry[] {
  const { pending } = args
  if (pending === null) return [...args.entries]

  const entries = args.entries.filter(
    (entry) => !(entry.kind === EEntryKind.TldrWritten && entry.anchorSeq === pending.anchorSeq),
  )
  const footer: TranscriptEntry = {
    kind: EEntryKind.TldrWritten,
    author: EAuthor.Model,
    key: PENDING_TLDR_KEY,
    text: pending.text,
    anchorSeq: pending.anchorSeq,
    throughSeq: 0,
    streaming: true,
  }

  for (let index = entries.length - 1; index >= 0; index--) {
    if (entries[index]?.kind === EEntryKind.TurnEnded) {
      return [...entries.slice(0, index), footer, ...entries.slice(index)]
    }
  }
  return [...entries, footer]
}
