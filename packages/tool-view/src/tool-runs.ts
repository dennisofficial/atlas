import {
  directoryOf,
  projectDirectoryAfter,
  UNKNOWN_PROJECT_DIRECTORY,
  type CallId,
  type Event,
  type EventOfType,
} from '@dltech/atlas-core'

import {
  attachmentsOf,
  brokenBy,
  NOTHING_ATTACHED,
  type ContextAttachment,
} from './tool-attachments'
import { firstPictureIn, type ToolPicture } from './tool-picture'
import { callStartsOf, NO_STARTS, type CallStarts } from './tool-starts'
import { imageOf } from './tools/images'

export { attachmentsOf, brokenBy, type ContextAttachment }
export { firstPictureIn, type ToolPicture }

export enum ECallState {
  Pending = 'pending',
  AwaitingApproval = 'awaiting-approval',
  Ok = 'ok',
  Failed = 'failed',
  Denied = 'denied',
}

export type ToolCallInput = {
  callId: CallId
  threadId?: string | undefined
  name: string
  input: unknown
  output: unknown
  modelText: string
  /** The project directory the agent stood in when it made the call, '' when the log never says. */
  cwd?: string | undefined
  image?: ToolPicture | undefined
  state: ECallState
  /** The error or denial reason, when there is one. */
  note: string | null
  at: string | null
  /** When the call began to run. Absent when it has not started, or when the log never says. */
  startedAt?: string | undefined
  /** Whether an earlier call that is still open holds this one back. */
  waiting?: boolean | undefined
  settledAt: string | null
  /**
   * What a still-running call has printed so far, pushed live from the tool rather than read off
   * the result. Absent once the call settles — the durable output takes over.
   */
  liveOutput?: string | undefined
  /** The approval the run is waiting on, when the transport names one apart from the call. */
  approvalId?: string | undefined
  attachments: readonly ContextAttachment[]
}

export type ToolCall = ToolCallInput

export type ToolRun = { key: string; openedBy: CallId; calls: readonly ToolCall[] }

export type LiveToolCall = {
  callId: CallId
  name: string
  input: unknown
  /** When the call opened, stamped as the first chunk of it arrived — the durable log lags behind. */
  at: string | null
  precededByBlocks: number
}

export type LiveToolRun = { run: ToolRun; precededByBlocks: number }

const OPEN: readonly ECallState[] = [ECallState.Pending, ECallState.AwaitingApproval]

export const settled = (call: ToolCall): boolean => !OPEN.includes(call.state)

export const succeeded = (call: ToolCall): boolean =>
  call.state === ECallState.Ok || OPEN.includes(call.state)

type Settle = {
  at: string
  state: ECallState
  output: unknown
  modelText: string
  note: string | null
  image: ToolCall['image']
}

function awaitingApprovalIn(events: readonly Event[]): ReadonlyMap<CallId, string> {
  const asked = new Map<CallId, string>()

  for (const event of events) {
    if (event.type === 'approval-requested') asked.set(event.callId, event.reason)
    if (event.type === 'approval-answered') asked.delete(event.callId)
  }

  return asked
}

function settlesOf(events: readonly Event[]): Map<CallId, Settle> {
  const settles = new Map<CallId, Settle>()

  for (const event of events) {
    if (event.type === 'tool-result') {
      settles.set(event.callId, {
        at: event.at,
        state: event.error === undefined ? ECallState.Ok : ECallState.Failed,
        output: event.output,
        modelText: event.modelText ?? '',
        note: event.error?.message ?? null,
        image: firstPictureIn({ parts: event.modelParts }),
      })
    }

    if (event.type === 'tool-denied') {
      settles.set(event.callId, {
        at: event.at,
        state: ECallState.Denied,
        output: undefined,
        modelText: '',
        note: event.reason,
        image: undefined,
      })
    }
  }

  return settles
}

type CallSeed = { callId: CallId; name: string; input: unknown; at: string | null; cwd: string }

const seedOf = (args: { event: EventOfType<'tool-called'>; cwd: string }): CallSeed => ({
  callId: args.event.callId,
  name: args.event.name,
  input: args.event.input,
  at: args.event.at,
  cwd: args.cwd,
})

function callOf(args: {
  seed: CallSeed
  settle: Settle | undefined
  awaiting: string | undefined
  attachments: readonly ContextAttachment[]
  starts: CallStarts
}): ToolCall {
  const { seed, settle, awaiting } = args
  const unsettled = awaiting === undefined ? ECallState.Pending : ECallState.AwaitingApproval
  const startedAt = args.starts.startedAt.get(seed.callId)

  return {
    callId: seed.callId,
    name: seed.name,
    input: seed.input,
    output: settle?.output,
    modelText: settle?.modelText ?? '',
    cwd: seed.cwd,
    state: settle?.state ?? unsettled,
    note: settle?.note ?? awaiting ?? null,
    image: settle?.image,
    at: seed.at,
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(args.starts.waiting.has(seed.callId) ? { waiting: true } : {}),
    settledAt: settle?.at ?? null,
    attachments: args.attachments,
  }
}

function runOf(args: {
  seeds: readonly CallSeed[]
  settles: ReadonlyMap<CallId, Settle>
  awaiting: ReadonlyMap<CallId, string>
  attachments: ReadonlyMap<CallId, readonly ContextAttachment[]>
  starts: CallStarts
}): ToolRun {
  const first = args.seeds[0]
  if (first === undefined) throw new Error('a tool run needs at least one call')

  return {
    key: `tools:${first.callId}`,
    openedBy: first.callId,
    calls: args.seeds.map((seed) =>
      callOf({
        seed,
        settle: args.settles.get(seed.callId),
        awaiting: args.awaiting.get(seed.callId),
        attachments: args.attachments.get(seed.callId) ?? NOTHING_ATTACHED,
        starts: args.starts,
      }),
    ),
  }
}

const showsPicture = (call: ToolCall | undefined): boolean =>
  call?.image !== undefined && imageOf(call) !== null

export const endsOnPicture = (run: ToolRun): boolean => showsPicture(run.calls.at(-1))

export const landingCallOf = (run: ToolRun): CallId =>
  endsOnPicture(run) ? (run.calls.at(-1)?.callId ?? run.openedBy) : run.openedBy

function splitAfterPictures(run: ToolRun): ToolRun[] {
  const groups: ToolCall[][] = []
  for (const call of run.calls) {
    const open = groups.at(-1)
    if (open === undefined || (showsPicture(open.at(-1)) && !showsPicture(call))) {
      groups.push([call])
      continue
    }
    open.push(call)
  }
  if (groups.length < 2) return [run]
  return groups.flatMap((calls) => {
    const first = calls[0]
    if (first === undefined) return []
    return [{ key: `tools:${first.callId}`, openedBy: first.callId, calls }]
  })
}

export function toolRuns(events: readonly Event[]): ToolRun[] {
  const settles = settlesOf(events)
  const awaiting = awaitingApprovalIn(events)
  const attachments = attachmentsOf(events)
  const starts = callStartsOf(events)
  const runs: CallSeed[][] = []
  let open = false
  let project = UNKNOWN_PROJECT_DIRECTORY

  for (const event of events) {
    project = projectDirectoryAfter({ at: project, event })

    if (brokenBy(event)) {
      open = false
      continue
    }
    if (event.type !== 'tool-called') continue

    const seed = seedOf({ event, cwd: event.cwd ?? directoryOf(project) })
    if (open) runs.at(-1)?.push(seed)
    else runs.push([seed])
    open = true
  }

  return runs.flatMap((seeds) =>
    splitAfterPictures(runOf({ seeds, settles, awaiting, attachments, starts })),
  )
}

const NO_SETTLES: ReadonlyMap<CallId, Settle> = new Map()

const NONE_AWAITING: ReadonlyMap<CallId, string> = new Map()

const NO_ATTACHMENTS: ReadonlyMap<CallId, readonly ContextAttachment[]> = new Map()

export function liveToolRuns(args: { calls: readonly LiveToolCall[]; cwd: string }): LiveToolRun[] {
  const runs: { precededByBlocks: number; seeds: CallSeed[] }[] = []

  for (const call of args.calls) {
    const seed: CallSeed = {
      callId: call.callId,
      name: call.name,
      input: call.input,
      at: call.at,
      cwd: args.cwd,
    }
    const open = runs.at(-1)

    if (open !== undefined && open.precededByBlocks === call.precededByBlocks) open.seeds.push(seed)
    else runs.push({ precededByBlocks: call.precededByBlocks, seeds: [seed] })
  }

  return runs.map((run) => ({
    run: runOf({
      seeds: run.seeds,
      settles: NO_SETTLES,
      awaiting: NONE_AWAITING,
      attachments: NO_ATTACHMENTS,
      starts: NO_STARTS,
    }),
    precededByBlocks: run.precededByBlocks,
  }))
}
