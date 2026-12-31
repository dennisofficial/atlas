import { describe, expect, it } from 'bun:test'

import { EShellStatus, type RecordEvent } from '@dltech/atlas-core'

import { foldShells, shellsOfEvents, type ShellsViewState } from '..'

const at = (n: number): string => `2026-11-08T10:00:0${n}.000Z`

const stamp = (body: Record<string, unknown>, n: number): RecordEvent =>
  ({ ...body, seq: n, at: at(n), threadId: 't1', id: `e${n}` }) as unknown as RecordEvent

const started = (n: number, extra: Record<string, unknown> = {}): RecordEvent =>
  stamp({ type: 'background-shell-started', shellId: 'shell-a', command: 'sleep 30', ...extra }, n)

const ended = (n: number, output: string, status = EShellStatus.Killed): RecordEvent =>
  stamp(
    {
      type: 'background-shell-ended',
      shellId: 'shell-a',
      command: 'sleep 30',
      status,
      output,
      droppedCharacters: 0,
      remainingCharacters: 0,
    },
    n,
  )

const awaiting = (n: number, output: string): RecordEvent =>
  stamp(
    {
      type: 'background-shell-awaiting-input',
      shellId: 'shell-a',
      command: 'sleep 30',
      output,
      droppedCharacters: 0,
      remainingCharacters: 0,
    },
    n,
  )

describe('the shells view', () => {
  it('starts a running row and fills it in when the shell ends', () => {
    const rows = shellsOfEvents([started(1, { cwd: '/work' }), ended(2, 'tick\ntick\n')])
    expect(rows).toEqual([
      {
        shellId: 'shell-a',
        name: 'sleep 30',
        command: 'sleep 30',
        cwd: '/work',
        status: EShellStatus.Killed,
        characters: 10,
        awaitingInput: false,
        changedAt: at(2),
      },
    ])
  })

  it('names the row by its description alone, and by the bare command without one', () => {
    const [named] = shellsOfEvents([started(1, { description: 'ticker' })])
    const [bare] = shellsOfEvents([started(1, { command: 'sleep\n  30', description: ' ' })])
    expect(named?.name).toBe('ticker')
    expect(bare?.name).toBe('sleep 30')
  })

  it('raises awaiting input and clears it on the ending', () => {
    const waiting = shellsOfEvents([started(1), awaiting(2, 'Continue? ')])
    expect(waiting[0]).toMatchObject({
      status: EShellStatus.Running,
      awaitingInput: true,
      characters: 10,
    })
    const done = foldShells(waiting, ended(3, 'ok\n', EShellStatus.Exited))
    expect(done[0]).toMatchObject({
      status: EShellStatus.Exited,
      awaitingInput: false,
      characters: 13,
    })
  })

  it('settles the row while the ending waits for the parent, and counts its output once', () => {
    const posted = stamp(
      {
        type: 'input-posted',
        inboxId: 7,
        kind: 'event',
        postedAt: at(2),
        event: { ...ended(2, 'tick\n', EShellStatus.Exited) },
      },
      3,
    )
    const waiting = shellsOfEvents([started(1), posted])
    expect(waiting[0]).toMatchObject({ status: EShellStatus.Exited, changedAt: at(2) })
    expect(foldShells(waiting, ended(4, 'tick\n', EShellStatus.Exited))[0]?.characters).toBe(5)
  })

  it('adds a row for an ending whose start it never saw', () => {
    const rows = shellsOfEvents([ended(1, 'late\n', EShellStatus.Exited)])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      shellId: 'shell-a',
      status: EShellStatus.Exited,
      characters: 5,
    })
  })

  it('keeps first-insertion order when a row is replaced', () => {
    const other = stamp({ type: 'background-shell-started', shellId: 'shell-b', command: 'ls' }, 2)
    const rows = shellsOfEvents([started(1), other, ended(3, '')])
    expect(rows.map((row) => row.shellId)).toEqual(['shell-a', 'shell-b'])
  })

  it('returns the same array for an unrelated event', () => {
    const state: ShellsViewState = shellsOfEvents([started(1)])
    expect(foldShells(state, stamp({ type: 'user-said', text: 'hi' }, 2))).toBe(state)
  })
})
