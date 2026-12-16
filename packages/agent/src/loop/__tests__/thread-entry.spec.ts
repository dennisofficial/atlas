import { describe, expect, it } from 'bun:test'

import { toRunId, toThreadId, type ThreadId } from '@dltech/atlas-core'

import { enterThread } from '../thread-entry'
import { PauseSignal } from '../pause-signal'
import { ETurnStatus, type TurnOutcome } from '../turn-outcome'
import { TurnRunner } from '../turn-runner.port'

const THREAD = toThreadId('thread-under-test')

type Entry = {
  threadId: ThreadId
  signal?: AbortSignal | undefined
  pause?: PauseSignal | undefined
  queuedAt?: string | undefined
}

const ended = (): TurnOutcome => ({ status: ETurnStatus.Completed, runId: toRunId('run-1') })

class RecordingRunner extends TurnRunner {
  readonly entries: { kind: 'say' | 'run' | 'resume'; args: Entry }[] = []

  say(args: Entry & { text: string }): Promise<TurnOutcome> {
    this.entries.push({ kind: 'say', args })
    return Promise.resolve(ended())
  }

  runTurn(args: Entry): Promise<TurnOutcome> {
    this.entries.push({ kind: 'run', args })
    return Promise.resolve(ended())
  }

  resume(args: Entry): Promise<TurnOutcome> {
    this.entries.push({ kind: 'resume', args })
    return Promise.resolve(ended())
  }
}

describe('the thread entry', () => {
  it('runs a turn when the log holds nothing to resume', async () => {
    const runner = new RecordingRunner()

    await enterThread({ runner, threadId: THREAD, resume: false })

    expect(runner.entries.map((entry) => entry.kind)).toEqual(['run'])
  })

  it('resumes when the log owes a continuation', async () => {
    const runner = new RecordingRunner()

    await enterThread({ runner, threadId: THREAD, resume: true })

    expect(runner.entries.map((entry) => entry.kind)).toEqual(['resume'])
  })

  it('carries the signal, the pause and the queued time to the runner', async () => {
    const runner = new RecordingRunner()
    const controller = new AbortController()
    const pause = new PauseSignal()

    await enterThread({
      runner,
      threadId: THREAD,
      resume: true,
      signal: controller.signal,
      pause,
      queuedAt: '2026-12-16T10:00:00.000Z',
    })

    expect(runner.entries[0]).toMatchObject({
      kind: 'resume',
      args: {
        threadId: THREAD,
        signal: controller.signal,
        pause,
        queuedAt: '2026-12-16T10:00:00.000Z',
      },
    })
  })
})
