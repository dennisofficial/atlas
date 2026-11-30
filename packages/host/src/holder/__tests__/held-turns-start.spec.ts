import { ETurnStatus, type LoopTurnRunner, PauseSignal } from '@dltech/atlas-agent'
import { ETurnCause, toRunId, type Event, type RunId, type ThreadId } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { HeldTurns } from '../held-turns'
import type { AppendBody } from '../record/append-drafts'

import { FakeLog, THREAD, depsOf } from './turn-log-fixture'

class SerialLog extends FakeLog {
  readonly committed: string[] = []
  private tail: Promise<unknown> = Promise.resolve()
  private release: (() => void) | undefined
  private readonly gate = new Promise<void>((resolve) => {
    this.release = resolve
  })

  openGate(): void {
    this.release?.()
  }

  override append(args: {
    threadId: ThreadId
    runId: RunId
    drafts: readonly AppendBody[]
  }): Promise<Event[]> {
    const run = this.tail.then(async () => {
      await this.gate
      this.committed.push(...args.drafts.map((draft) => draft.type))
      return []
    })
    this.tail = run.catch(() => undefined)
    return run
  }
}

describe('HeldTurns turn start', () => {
  it('starts the runner before the turn-started append commits and keeps the append first', async () => {
    const log = new SerialLog()
    const turns = new HeldTurns(depsOf())
    let runnerStartedWith: readonly string[] | undefined
    const runner = {
      runTurn: async () => {
        runnerStartedWith = [...log.committed]
        const appended = log.append({
          threadId: THREAD,
          runId: toRunId('run-runner'),
          drafts: [
            { type: 'turn-started', turnId: 'runner-first-append', cause: ETurnCause.Input },
          ],
        })
        log.openGate()
        await appended
        return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
      },
    } as unknown as LoopTurnRunner

    await turns.drive({
      runner,
      record: log,
      threadId: THREAD,
      pause: new PauseSignal(),
      resume: false,
    })

    expect(runnerStartedWith).toEqual([])
    expect(log.committed).toEqual(['turn-started', 'turn-started', 'turn-ended'])
  })

  it('ends the turn only after the start append settled', async () => {
    const log = new SerialLog()
    const turns = new HeldTurns(depsOf())
    const runner = {
      runTurn: async () => {
        log.openGate()
        return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
      },
    } as unknown as LoopTurnRunner

    await turns.drive({
      runner,
      record: log,
      threadId: THREAD,
      pause: new PauseSignal(),
      resume: false,
    })

    expect(log.committed).toEqual(['turn-started', 'turn-ended'])
  })

  it('still runs the turn when the start append is refused', async () => {
    const log = new FakeLog()
    log.failAppend = true
    const turns = new HeldTurns(depsOf())
    let ran = false
    const runner = {
      runTurn: async () => {
        ran = true
        return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
      },
    } as unknown as LoopTurnRunner

    await turns.drive({
      runner,
      record: log,
      threadId: THREAD,
      pause: new PauseSignal(),
      resume: false,
    })

    expect(ran).toBe(true)
  })
})
