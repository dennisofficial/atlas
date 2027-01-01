import {
  EProcessOutcome,
  ProcessPort,
  toThreadId,
  type ProcessHandle,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { afterEach, describe, expect, it, jest } from 'bun:test'

import { BashTool } from '../bash'
import { NEVER_SENT_REASON } from '../bash-output'
import { EBashExecOutcome } from '../bash-span-detail'
import { files, launcher, useTempAtlasHome } from './support'

useTempAtlasHome()

afterEach(() => {
  jest.useRealTimers()
})

const SHELL_ID = 'shell-1a2b3c4d'

class UnreachablePort extends ProcessPort {
  constructor(private readonly args: { mayHaveStarted: boolean; printed: string }) {
    super()
  }

  spawn(): ProcessHandle {
    const { mayHaveStarted, printed } = this.args
    return {
      stdout: new ReadableStream({
        start: (controller) => {
          controller.enqueue(new TextEncoder().encode(printed))
          controller.close()
        },
      }),
      stderr: new ReadableStream({ start: (controller) => controller.close() }),
      exited: new Promise(() => undefined),
      outcome: Promise.resolve({
        kind: EProcessOutcome.Unreachable,
        shellId: SHELL_ID,
        execKey: 'call-1.0',
        mayHaveStarted,
      }),
      terminate: () => undefined,
      foregroundDeadlineOwned: true,
    }
  }

  which(): string {
    return 'bash'
  }
}

const run = (args: { mayHaveStarted: boolean; printed: string }): Promise<ToolOutcome> =>
  new BashTool({ launcher, files, processes: new UnreachablePort(args) }).invoke({
    input: { description: 'Run the suite', command: 'bun test' },
    signal: new AbortController().signal,
    idempotencyKey: 'bash-1',
    projectDirectory: '/tmp',
    threadId: toThreadId('thread-1'),
  })

describe('a bash call whose sandbox stopped answering', () => {
  it('hands the turn back, keeps what was printed and tracks the command as a shell', async () => {
    const outcome = await run({ mayHaveStarted: true, printed: 'compiling\n' })

    if (!outcome.ok) throw new Error(outcome.reason)
    expect(outcome.output).toMatchObject({
      shellId: SHELL_ID,
      backgrounded: true,
      lostContact: true,
      execKey: 'call-1.0',
      stdout: 'compiling\n',
    })
    expect(outcome.modelText).toContain('compiling')
    expect(outcome.modelText).toContain('the result of `bun test` is unknown')
    expect(outcome.modelText).toContain('Check its effects before you run it again')
    expect(outcome.envelope).toMatchObject({ source: 'bash', body: 'compiling' })
    expect(outcome.spanDetail).toMatchObject({ 'exec.outcome': EBashExecOutcome.Unreachable })
  })

  it('does not wait for ever to hear whether the workdir exists', async () => {
    jest.useFakeTimers()
    const silent = Object.assign(Object.create(files), { stat: () => new Promise(() => undefined) })
    const pending = new BashTool({
      launcher,
      files: silent,
      processes: new UnreachablePort({ mayHaveStarted: true, printed: '' }),
    }).invoke({
      input: { description: 'Run the suite', command: 'bun test', workdir: '/elsewhere' },
      signal: new AbortController().signal,
      idempotencyKey: 'bash-1',
      projectDirectory: '/tmp',
      threadId: toThreadId('thread-1'),
    })
    await Promise.resolve()
    jest.advanceTimersByTime(60_000)

    expect(await pending).toMatchObject({ ok: false, reason: NEVER_SENT_REASON })
  })

  it('says that nothing ran when the command never left the host', async () => {
    const outcome = await run({ mayHaveStarted: false, printed: '' })

    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.reason).toContain('never sent and nothing ran')
  })
})
