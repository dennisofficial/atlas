import { existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  ESandboxWakeState,
  sandboxWakesOf,
  type RecordEvent,
  type SandboxWake,
} from '@dltech/atlas-core'

import type { HostKnobs } from '../../testing/fault-rig'
import { waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import { recordedRequestsOf } from '../../testing/model-requests'

export const WAKE_GATE = 'wake-gate'

export const requestsFileOf = (name: string): string =>
  join(
    tmpdir(),
    `atlas-${name}-requests-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.jsonl`,
  )

export const wakeKnobsOf = (requestsFile: string): HostKnobs => ({
  wakeGateFile: WAKE_GATE,
  modelRequestsFile: requestsFile,
})

export const recordOf = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  (await ctx.record()).map((row) => row.event as RecordEvent)

export const wakesOf = async (ctx: HandoffContext): Promise<SandboxWake[]> =>
  sandboxWakesOf(await recordOf(ctx))

export const ofType = <T extends RecordEvent['type']>(
  events: readonly RecordEvent[],
  type: T,
): Extract<RecordEvent, { type: T }>[] =>
  events.filter((event): event is Extract<RecordEvent, { type: T }> => event.type === type)

export const modelRequestsOf = (args: { file: string; sessionId: string }): number =>
  existsSync(args.file)
    ? recordedRequestsOf(args.file).filter((request) => request.sessionId === args.sessionId).length
    : 0

export const releaseWake = (args: { ctx: HandoffContext; verdict?: string }): void => {
  writeFileSync(args.ctx.path(WAKE_GATE), args.verdict ?? 'go')
}

export const waitForWakeStates = async (args: {
  ctx: HandoffContext
  what: string
  states: readonly ESandboxWakeState[]
  timeoutMs?: number
}): Promise<void> =>
  waitUntil({
    what: args.what,
    check: async () => {
      const seen = (await wakesOf(args.ctx)).map((wake) => wake.state)
      return seen.length === args.states.length && args.states.every((s, i) => seen[i] === s)
    },
    timeoutMs: args.timeoutMs ?? 30_000,
  })

export const waitForModelRequests = async (args: {
  file: string
  sessionId: string
  count: number
  what: string
  timeoutMs?: number
}): Promise<void> =>
  waitUntil({
    what: args.what,
    check: async () => modelRequestsOf(args) >= args.count,
    timeoutMs: args.timeoutMs ?? 30_000,
  })
