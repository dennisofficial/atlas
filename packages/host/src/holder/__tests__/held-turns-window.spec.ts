import { ETurnStatus, PauseSignal, type LoopTurnRunner } from '@dltech/atlas-agent'
import { toRunId } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { HeldTurns } from '../held-turns'
import { closeOpenTurn } from '../orphan-turn'
import type { SessionRecord } from '../record/record-adapter'
import { ORPHAN_INTERRUPTED, STOPPED_BY_OPERATOR } from '../turn-boundary'
import { FakeLog, THREAD, depsOf, openTurnIn } from './turn-log-fixture'

const runnerOf = (): LoopTurnRunner =>
  ({
    runTurn: async () => {
      return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
    },
  }) as unknown as LoopTurnRunner

const drive = (args: { log: FakeLog }) =>
  new HeldTurns(depsOf()).drive({
    runner: runnerOf(),
    record: args.log,
    threadId: THREAD,
    pause: new PauseSignal(),
    resume: false,
  })

describe('a turn does not wait for the record window below the head', () => {
  it('ends a completed turn without loading the window', async () => {
    const log = new FakeLog(THREAD, openTurnIn('turn-1'))

    await drive({ log })

    expect(log.appended.map((draft) => draft.type)).toEqual(['turn-ended'])
    expect(log.readyCalls).toBe(0)
  })

  it('closes an orphan turn the host interrupted without loading the window', async () => {
    const log = new FakeLog(THREAD, openTurnIn('turn-orphan'))

    await closeOpenTurn({
      deps: depsOf(),
      record: log as unknown as SessionRecord,
      ending: ORPHAN_INTERRUPTED,
    })

    expect(log.appended.map((draft) => draft.type)).toEqual(['turn-ended'])
    expect(log.readyCalls).toBe(0)
  })

  it('loads the window when the operator stops a turn, which may rewind its input', async () => {
    const log = new FakeLog(THREAD, openTurnIn('turn-orphan'))

    await closeOpenTurn({
      deps: depsOf(),
      record: log as unknown as SessionRecord,
      ending: STOPPED_BY_OPERATOR,
    })

    expect(log.readyCalls).toBe(1)
  })
})
