import { describe, expect, it } from 'bun:test'

import { ECallState } from '../../tool-runs'
import { commandViewOf, ECommandPhase, terminalTextOf } from '../command-view'
import { aCall, aShell } from './fixture'

describe('terminalTextOf', () => {
  it('drops colours and window titles', () => {
    expect(terminalTextOf('\x1B]0;title\x07\x1B[32mpass\x1B[0m one\n')).toBe('pass one')
  })

  it('keeps the last state of a line that rewrites itself', () => {
    expect(terminalTextOf('10%\r50%\r100%\ndone\r\n')).toBe('100%\ndone')
  })
})

describe('commandViewOf', () => {
  it('ignores every other tool', () => {
    expect(commandViewOf(aCall({ name: 'read', input: { path: 'a.ts' } }))).toBeUndefined()
  })

  it('has no view until the command itself has arrived', () => {
    expect(
      commandViewOf(aCall({ name: 'bash', input: {}, state: ECallState.Pending })),
    ).toBeUndefined()
  })

  it('tells a running command from one that waits its turn', () => {
    const call = aCall({
      name: 'bash',
      input: { command: 'bun test' },
      state: ECallState.Pending,
    })
    expect(commandViewOf(call)?.phase).toBe(ECommandPhase.Running)
    expect(commandViewOf({ ...call, waiting: true })?.phase).toBe(ECommandPhase.Waiting)
  })

  it('shows what an ended command printed, with its exit code', () => {
    expect(
      commandViewOf(aShell({ command: 'ls missing\n', stdout: 'no such file\n', exitCode: 2 })),
    ).toEqual({
      command: 'ls missing',
      phase: ECommandPhase.Ended,
      output: 'no such file',
      exitCode: 2,
      continuation: undefined,
    })
  })

  it('says where a command that left the foreground went', () => {
    const left = (output: Record<string, unknown>) =>
      commandViewOf(
        aCall({
          name: 'bash',
          input: { command: 'build' },
          output: { stdout: '', stderr: '', backgrounded: true, shellId: 'shell-1', ...output },
        }),
      )?.continuation
    expect(left({})).toBe('Continues in the background as shell-1')
    expect(left({ lostContact: true })).toBe('The sandbox stopped answering. Tracked as shell-1')
  })

  it('shows stderr after stdout', () => {
    const view = commandViewOf(
      aCall({
        name: 'bash',
        input: { command: 'build' },
        output: { stdout: 'out', stderr: 'err', exitCode: 1 },
      }),
    )
    expect(view?.output).toBe('out\nerr')
  })

  it('leaves a silent command silent instead of showing the note written for the model', () => {
    const call = aShell({ command: 'true' })
    expect(
      commandViewOf({ ...call, modelText: 'The command completed with no output.' })?.output,
    ).toBe('')
  })

  it('shows the reason when the command never ran', () => {
    const view = commandViewOf(
      aCall({
        name: 'bash',
        input: { command: 'build' },
        state: ECallState.Failed,
        note: 'could not start a shell',
      }),
    )
    expect(view?.output).toBe('could not start a shell')
    expect(view?.exitCode).toBeNull()
  })
})
