import { describe, expect, it } from 'bun:test'

import { ESandboxWakeStage, ESandboxWakeState } from '@dltech/atlas-core'
import {
  sandboxWakeEntryOf,
  type SandboxWakeEntry,
  EWorkAction,
  type WorkCall,
} from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import { isSameItem } from '../same-item'
import { ENoticeTone } from '../transcript-kind'
import type { NoticeItem } from '../transcript-notices'
import { viewOfItem } from '../transcript-tools'
import {
  EToolFamily,
  ETranscriptKind,
  type ToolCallItem,
  type TranscriptItem,
} from '../transcript-items'

const agent = (overrides: Partial<Extract<TranscriptItem, { kind: ETranscriptKind.Agent }>> = {}) =>
  ({ kind: ETranscriptKind.Agent, id: 'a', text: 'hi', streaming: true, ...overrides }) as const

const WORK_COMMAND: WorkCall = {
  action: EWorkAction.Command,
  path: null,
  running: false,
  failed: false,
  live: 'Running ls',
}
const call = (overrides: Partial<ToolCallItem> = {}): ToolCallItem => ({
  id: 'c1',
  kind: EToolKind.Shell,
  state: EToolState.Running,
  label: 'ls',
  work: WORK_COMMAND,
  ...overrides,
})

const tools = (calls: ToolCallItem[]): TranscriptItem => ({
  kind: ETranscriptKind.Tools,
  id: 't',
  calls,
})

describe('isSameItem', () => {
  it('treats an equal copy as the same', () => {
    expect(isSameItem({ previous: agent(), next: agent() })).toBe(true)
  })

  it('differs when text or streaming changes', () => {
    expect(isSameItem({ previous: agent(), next: agent({ text: 'hi!' }) })).toBe(false)
    expect(isSameItem({ previous: agent(), next: agent({ streaming: false }) })).toBe(false)
  })

  it('differs across kinds and ids', () => {
    const user: TranscriptItem = { kind: ETranscriptKind.User, id: 'a', text: 'hi' }
    expect(isSameItem({ previous: agent(), next: user })).toBe(false)
    expect(isSameItem({ previous: agent(), next: agent({ id: 'b' }) })).toBe(false)
    expect(isSameItem({ previous: agent(), next: agent({ at: '2026-10-22T10:00:01.000Z' }) })).toBe(
      false,
    )
  })

  it('differs when a held call starts', () => {
    const held = call({ view: { ...viewOfItem(call()), waiting: true } })
    const started = call({ view: viewOfItem(call()) })

    expect(isSameItem({ previous: tools([held]), next: tools([started]) })).toBe(false)
  })

  it('compares each tool call field', () => {
    const base = tools([call()])
    expect(isSameItem({ previous: base, next: tools([call()]) })).toBe(true)
    for (const changed of [
      call({ state: EToolState.Done }),
      call({ label: 'pwd' }),
      call({ output: 'x' }),
      call({ errorText: 'boom' }),
      call({ elapsed: '1s' }),
      call({ id: 'c2' }),
      call({ title: 'Ran ls' }),
      call({ family: EToolFamily.Plan }),
      call({ at: '2026-10-22T10:00:01.000Z' }),
      call({ kind: EToolKind.Read }),
    ]) {
      expect(isSameItem({ previous: base, next: tools([changed]) })).toBe(false)
    }
    expect(isSameItem({ previous: base, next: tools([call(), call({ id: 'c2' })]) })).toBe(false)
  })
})

const wakeEntry = (state: ESandboxWakeState): SandboxWakeEntry =>
  sandboxWakeEntryOf({
    key: 'evt_wake',
    wake: {
      wakeId: 'wake-1',
      provider: 'agent37',
      instanceId: undefined,
      sleptForMs: undefined,
      startedAt: '2026-12-04T14:48:47.901Z',
      startedSeq: 3145,
      state,
      stage: ESandboxWakeStage.Wake,
      durationMs: undefined,
      reason: undefined,
      report: undefined,
      failure: undefined,
      sandboxReason: undefined,
    },
  })

const wakeNotice = (over: Partial<NoticeItem> = {}): TranscriptItem => ({
  kind: ETranscriptKind.Notice,
  id: 'evt_wake',
  title: 'Waking sandbox…',
  body: '',
  tone: ENoticeTone.Quiet,
  wake: wakeEntry(ESandboxWakeState.Waking),
  wakeLatest: true,
  ...over,
})

describe('isSameItem for a wake row', () => {
  it('redraws when the row stops being the latest or its wake settles', () => {
    const base = wakeNotice()
    expect(isSameItem({ previous: base, next: wakeNotice() })).toBe(true)
    expect(isSameItem({ previous: base, next: wakeNotice({ wakeLatest: false }) })).toBe(false)
    expect(
      isSameItem({
        previous: base,
        next: wakeNotice({ wake: wakeEntry(ESandboxWakeState.Failed) }),
      }),
    ).toBe(false)
  })
})
