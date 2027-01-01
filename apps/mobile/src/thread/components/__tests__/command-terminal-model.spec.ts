import { describe, expect, it } from 'bun:test'

import { ECommandPhase, type CommandView } from '@dltech/atlas-client/transcript'

import { ETerminalNote, TERMINAL_MAX_CHARACTERS, terminalBodyOf } from '../command-terminal-model'

const view = (extra: Partial<CommandView> = {}): CommandView => ({
  command: 'bun test',
  phase: ECommandPhase.Running,
  output: '',
  exitCode: null,
  continuation: undefined,
  ...extra,
})

const ended = (extra: Partial<CommandView> = {}) =>
  view({ phase: ECommandPhase.Ended, exitCode: 0, ...extra })

describe('terminalBodyOf', () => {
  it('says why there is nothing to show in each phase', () => {
    const noteOf = (call: CommandView) => terminalBodyOf({ view: call, live: '' }).note

    expect(noteOf(view({ phase: ECommandPhase.Waiting }))).toBe(ETerminalNote.Waiting)
    expect(noteOf(view())).toBe(ETerminalNote.NoOutputYet)
    expect(noteOf(ended())).toBe(ETerminalNote.NoOutput)
  })

  it('shows the live text while the command runs', () => {
    const body = terminalBodyOf({ view: view(), live: 'one\ntwo' })

    expect(body.output).toBe('one\ntwo')
    expect(body.note).toBeUndefined()
    expect(body.exit).toBeUndefined()
  })

  it('keeps the live text until the ended command has its output', () => {
    expect(terminalBodyOf({ view: ended(), live: 'half' }).output).toBe('half')
    expect(terminalBodyOf({ view: ended({ output: 'whole' }), live: 'half' }).output).toBe('whole')
  })

  it('says where a command went when it left the foreground, with or without output', () => {
    const continuation = 'Continues in the background as shell-1'
    const left = (output: string) =>
      terminalBodyOf({ view: ended({ exitCode: null, output, continuation }), live: '' })

    expect(left('').note).toBe(continuation)
    expect(left('started').note).toBe(continuation)
  })

  it('names a non-zero exit code only', () => {
    expect(terminalBodyOf({ view: ended({ exitCode: 2 }), live: '' }).exit).toBe('Exit code 2')
    expect(terminalBodyOf({ view: ended(), live: '' }).exit).toBeUndefined()
    expect(terminalBodyOf({ view: ended({ exitCode: null }), live: '' }).exit).toBeUndefined()
  })

  it('keeps the newest whole lines of a long output', () => {
    const output = Array.from({ length: 10_000 }, (_, index) => `line ${index}`).join('\n')
    const body = terminalBodyOf({ view: ended({ output }), live: '' })

    expect(body.clipped).toBe(true)
    expect(body.output.length).toBeLessThanOrEqual(TERMINAL_MAX_CHARACTERS)
    expect(body.output.startsWith('line ')).toBe(true)
    expect(body.output.endsWith('line 9999')).toBe(true)
    expect(terminalBodyOf({ view: ended({ output: 'short' }), live: '' }).clipped).toBe(false)
  })
})
