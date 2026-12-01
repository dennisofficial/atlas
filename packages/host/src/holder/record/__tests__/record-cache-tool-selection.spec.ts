import { describe, expect, it } from 'bun:test'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import { ControlPlane } from '@dltech/atlas-control'
import {
  activeDeclarationsOf,
  chainHash,
  encodeHostState,
  EToolEffect,
  foldHostState,
  foldKeyOf,
  initialHostState,
  selectedToolNamesOfState,
  TOOL_SEARCH_NAME,
  toCallId,
  type RecordEvent,
  type RecordEventBody,
  type ToolDeclaration,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { ERecordLoadPath } from '../record-load-meter'
import { RecordCache } from '../record-cache'
import { AT, SESSION, THREAD, answered, appendTo, said, transcriptOf } from './resume-fixtures'

const NO_VIEWS_KEY = foldKeyOf({ views: [] })
const SEARCH_CALL = toCallId('call-search')
const DISCOVERED = ['mcp__docs__search', 'mcp__mail__send'] as const

const toolOf = (args: { name: string; deferred?: true }): ToolDeclaration => ({
  name: args.name,
  description: `${args.name} does something`,
  effect: EToolEffect.Read,
  inputSchema: z.object({}),
  ...(args.deferred === true ? { deferred: true as const } : {}),
})

const declarations = [
  toolOf({ name: 'read' }),
  toolOf({ name: 'mcp__docs__search', deferred: true }),
  toolOf({ name: 'mcp__mail__send', deferred: true }),
]

const openThread = async () => {
  const store = new InMemoryControlStore({ clock: () => AT })
  const plane = new ControlPlane({ store })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
  const { epoch } = await plane.grant({ sessionId: SESSION, hostId: 1 })
  return { plane, store, epoch }
}

const searched = (): RecordEventBody[] => [
  ...transcriptOf(8),
  {
    type: 'tool-called',
    callId: SEARCH_CALL,
    name: TOOL_SEARCH_NAME,
    input: { query: 'docs' },
    ordinal: 0,
  },
  { type: 'tool-dispatched', callId: SEARCH_CALL, name: TOOL_SEARCH_NAME },
  {
    type: 'tool-result',
    callId: SEARCH_CALL,
    name: TOOL_SEARCH_NAME,
    output: 'found',
    discoveredTools: DISCOVERED,
  },
  { type: 'rotated', handoff: 'h' },
  ...transcriptOf(10),
]

const rowOf = (events: readonly RecordEvent[]) => {
  const state = foldHostState({ state: { ...initialHostState, threadId: THREAD }, events })
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error('the test state is oversize')
  const at = events[events.length - 1] as RecordEvent
  return {
    threadId: THREAD as string,
    atSeq: at.seq,
    headHash: chainHash(at) as string,
    foldVersion: NO_VIEWS_KEY,
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    pendingInputs: 0,
    owesEnding: false,
    epoch: 1,
  }
}

const searchSeqOf = (events: readonly RecordEvent[]): number => {
  const result = events.find(
    (event) => event.type === 'tool-result' && event.discoveredTools !== undefined,
  )
  if (result === undefined) throw new Error('the corpus has no discovery')
  return result.seq
}

const loaded = async (args: { checkpoint: boolean }) => {
  const { plane, epoch } = await openThread()
  const { events } = await appendTo({ plane, epoch, bodies: searched() })
  if (args.checkpoint) await plane.writeCheckpoint(rowOf(events))
  const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })
  await cache.ready()
  return { cache, report, events, plane }
}

describe('the tool selection a RecordCache resumes with', () => {
  it('keeps the names a search below the window found, from a checkpoint row', async () => {
    const { cache, report, events } = await loaded({ checkpoint: true })

    expect(report.path).toBe(ERecordLoadPath.Checkpoint)
    expect(report.checkpointAtSeq).toBe(events.length)
    expect(selectedToolNamesOfState(cache.hostState())).toEqual([...DISCOVERED])
    expect(cache.windowEvents().length).toBeGreaterThan(0)
    expect(cache.windowEvents()[0]?.type).toBe('rotated')
    expect(Math.min(...cache.windowEvents().map((event) => event.seq))).toBeGreaterThan(
      searchSeqOf(events),
    )
  })

  it('keeps the names when the window is filled from a cold fold', async () => {
    const { cache, report, events } = await loaded({ checkpoint: false })

    expect(report.path).toBe(ERecordLoadPath.Cold)
    expect(selectedToolNamesOfState(cache.hostState())).toEqual([...DISCOVERED])
    expect(cache.windowEvents().some((event) => event.type === 'rotated')).toBe(true)
    expect(searchSeqOf(events)).toBeLessThan(
      Math.min(...cache.windowEvents().map((event) => event.seq)),
    )
  })

  it('loads only the deferred declarations the resumed state selected', async () => {
    const { cache } = await loaded({ checkpoint: true })

    const active = activeDeclarationsOf({
      declarations,
      selected: selectedToolNamesOfState(cache.hostState()),
    })

    expect(active.map((entry) => entry.name)).toEqual(['read', ...DISCOVERED])
    expect(active.some((entry) => entry.name === 'mcp__docs__search')).toBe(true)
  })

  it('keeps a selection below the window after appending and reloading from a checkpoint', async () => {
    const { plane, epoch } = await openThread()
    const { events } = await appendTo({ plane, epoch, bodies: searched() })
    await plane.writeCheckpoint(rowOf(events))
    const { cache } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    const appended = await appendTo({
      plane,
      epoch,
      bodies: [said('later'), answered('done')],
    })
    cache.extend({ events: appended.events, head: appended.head })

    expect(selectedToolNamesOfState(cache.hostState())).toEqual([...DISCOVERED])
  })
})
