import { describe, expect, it } from 'bun:test'
import { EBlockKind, toCallId } from '@dltech/atlas-core'

import { toStepId } from '../../channel'
import { assembleTranscript } from '../derive-transcript'
import { durableEntries } from '../durable-entries'
import type { InFlightStep } from '../in-flight-steps'
import { EEntryKind, type ToolsRanEntry } from '../transcript-model'
import { log } from './fixture'
import { called, callId, result } from './tool-fixture'

const click = (n: number, tabId: string) =>
  called({ n, name: 'browser', input: { action: 'click', tabId, x: 1, y: 2 } })

const durable = (args: { n: number; tabId: string }) =>
  durableEntries({
    events: log([
      click(args.n, args.tabId),
      result({ n: args.n, name: 'browser', output: { ok: true, tabId: args.tabId } }),
    ]),
  })

const liveStep = (args: {
  n: number
  name: string
  tabId: string
  precededByBlocks: number
}): InFlightStep => ({
  stepId: toStepId('run-live:1:0'),
  blocks: [{ id: 'r0', kind: EBlockKind.Reasoning, text: 'hmm' }],
  calls: [
    {
      callId: callId(args.n),
      name: args.name,
      input: { action: 'click', tabId: args.tabId, x: 3, y: 4 },
      at: null,
      precededByBlocks: args.precededByBlocks,
    },
  ],
  end: null,
  supersededBy: null,
  errorMessage: null,
})

const toolEntries = (args: {
  tabId: string
  name?: string
  precededByBlocks?: number
}): ToolsRanEntry[] =>
  assembleTranscript({
    durable: durable({ n: 1, tabId: args.tabId }),
    live: [
      liveStep({
        n: 2,
        name: args.name ?? 'browser',
        tabId: args.tabId,
        precededByBlocks: args.precededByBlocks ?? 1,
      }),
    ],
  }).entries.flatMap((entry) => (entry.kind === EEntryKind.ToolsRan ? [entry] : []))

describe('a browser run a live call continues', () => {
  it('renders as one ToolsRan entry keyed by its first call', () => {
    const entries = toolEntries({ tabId: 'tab-1' })

    expect(entries).toHaveLength(1)
    expect(entries[0]?.key).toBe('tools:call-1')
    expect(entries[0]?.run.calls.map((call) => call.callId)).toEqual([callId(1), callId(2)])
  })

  const tabsStep = (): InFlightStep =>
    liveStep({ n: 2, name: 'browser', tabId: 'tab-1', precededByBlocks: 1 })

  const tabsRun = (args: { outputs: ReadonlyMap<ReturnType<typeof toCallId>, string> }) =>
    assembleTranscript({
      durable: durableEntries({
        events: log([called({ n: 1, name: 'browser', input: { action: 'tabs' } })]),
      }),
      live: [tabsStep()],
      outputs: args.outputs,
    }).entries.filter((entry) => entry.kind === EEntryKind.ToolsRan)

  it('matches a tabs call to the live call through its output tabId', () => {
    const entries = assembleTranscript({
      durable: durableEntries({
        events: log([
          called({ n: 1, name: 'browser', input: { action: 'tabs' } }),
          result({ n: 1, name: 'browser', output: { ok: true, tabId: 'tab-1' } }),
        ]),
      }),
      live: [tabsStep()],
    }).entries.filter((entry) => entry.kind === EEntryKind.ToolsRan)

    expect(entries).toHaveLength(1)
  })

  it('matches a still-running tabs call through its activity tabId', () => {
    const entries = tabsRun({
      outputs: new Map([[toCallId('call-1'), JSON.stringify({ tabId: 'tab-1', host: 'a.test' })]]),
    })

    expect(entries).toHaveLength(1)
  })

  it('keeps the runs apart when the live call is on another tab', () => {
    const entries = assembleTranscript({
      durable: durable({ n: 1, tabId: 'tab-1' }),
      live: [liveStep({ n: 2, name: 'browser', tabId: 'tab-2', precededByBlocks: 1 })],
    }).entries.filter((entry) => entry.kind === EEntryKind.ToolsRan)

    expect(entries).toHaveLength(2)
  })

  it('keeps the runs apart when the live call is not a browser call', () => {
    const model = assembleTranscript({
      durable: durable({ n: 1, tabId: 'tab-1' }),
      live: [liveStep({ n: 2, name: 'bash', tabId: 'tab-1', precededByBlocks: 1 })],
    })

    expect(model.entries.filter((entry) => entry.kind === EEntryKind.ToolsRan)).toHaveLength(2)
  })
})

describe('a run whose call never settled', () => {
  const pending = durableEntries({
    events: log([called({ n: 1, name: 'browser', input: { action: 'click', tabId: 'tab-1' } })]),
  })

  const interruptedOf = (working: boolean | undefined): boolean | undefined => {
    const model = assembleTranscript({ durable: pending, live: [], working })
    const [entry] = model.entries.filter((candidate) => candidate.kind === EEntryKind.ToolsRan)
    return entry?.interrupted
  }

  it('is interrupted once the turn is over, so nothing spins at rest', () => {
    expect(interruptedOf(undefined)).toBe(true)
    expect(interruptedOf(false)).toBe(true)
  })

  it('is live while the turn still runs', () => {
    expect(interruptedOf(true)).toBe(false)
  })
})
