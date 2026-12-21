import { describe, expect, it } from 'bun:test'

import { ECallState } from '../../tool-runs'
import {
  commandLabel,
  detailOf,
  dictatedContentOf,
  inputOf,
  outputOf,
  reasonOf,
  records,
} from '../reading'
import { aCall } from './fixture'

describe('what a command without a description is labelled', () => {
  const labelOf = (command: string): string =>
    commandLabel(aCall({ name: 'bash', input: { command } }))

  it('keeps a command of up to 72 characters as it is', () => {
    expect(labelOf('c'.repeat(72))).toBe('c'.repeat(72))
  })

  it('cuts a longer command so the ellipsis is the 72nd character', () => {
    expect(labelOf('c'.repeat(73))).toBe(`${'c'.repeat(71)}…`)
  })

  it('counts a character outside the basic plane as one', () => {
    expect(labelOf('😀'.repeat(72))).toBe('😀'.repeat(72))
    expect(labelOf('😀'.repeat(73))).toBe(`${'😀'.repeat(71)}…`)
  })

  it('marks a multi-line command after its first line, then clips', () => {
    expect(labelOf('ls\npwd')).toBe('ls …')
    expect(labelOf(`${'c'.repeat(70)}\npwd`)).toBe(`${'c'.repeat(70)} …`)
    expect(labelOf(`${'c'.repeat(71)}\npwd`)).toBe(`${'c'.repeat(71)}…`)
  })
})

describe('what an opened call has to show', () => {
  it('shows what a command printed on BOTH streams, not only stdout', () => {
    const call = aCall({
      name: 'bash',
      output: { command: 'tsc', stdout: 'checking…', stderr: 'error TS2345', exitCode: 2 },
    })

    expect(detailOf(call)).toEqual(['checking…', 'error TS2345'])
  })

  it('falls back to the stream that spoke when stdout was silent', () => {
    const call = aCall({ name: 'bash', output: { stdout: '', stderr: 'permission denied' } })

    expect(detailOf(call)).toEqual(['permission denied'])
  })

  it('hands back the reason a call never ran', () => {
    const call = aCall({ name: 'write', state: ECallState.Denied, note: 'outside the workspace' })

    expect(reasonOf(call)).toBe('outside the workspace')
    expect(reasonOf(aCall({ name: 'read' }))).toBe('')
  })
})

describe('what a call carries when its input or output is not an object', () => {
  it.each([
    ['a list', ['ls']],
    ['null', null],
    ['text', 'ls'],
  ])('reads %s as an empty record', (_, value) => {
    const call = aCall({ name: 'bash', input: value, output: value })

    expect(inputOf(call)).toEqual({})
    expect(outputOf(call)).toEqual({})
  })

  it('keeps only the object entries of a list', () => {
    expect(records([{ path: 'a.ts' }, ['b.ts'], null, 'c.ts'])).toEqual([{ path: 'a.ts' }])
  })
})

describe('what a call is still dictating', () => {
  it('reads a write’s whole file off the call', () => {
    const call = aCall({ name: 'write', input: { path: '/repo/a.ts', content: 'const a = 1' } })

    expect(dictatedContentOf(call)).toBe('const a = 1')
  })

  it('reads an edit’s replacement text off the call', () => {
    const call = aCall({
      name: 'edit',
      input: { path: '/repo/a.ts', oldString: 'const a = 1', newString: 'const b = 2' },
    })

    expect(dictatedContentOf(call)).toBe('const b = 2')
  })

  it('claims nothing for a call that dictates no file content', () => {
    expect(dictatedContentOf(aCall({ name: 'bash', input: { command: 'ls' } }))).toBeUndefined()
    expect(
      dictatedContentOf(aCall({ name: 'edit', input: { path: '/repo/a.ts' } })),
    ).toBeUndefined()
  })
})
