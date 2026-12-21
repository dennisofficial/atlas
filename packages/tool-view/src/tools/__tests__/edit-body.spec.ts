import { describe, expect, it } from 'bun:test'

import { EDiffLine } from '@dltech/atlas-core'

import { ECallState } from '../../tool-runs'
import { editBodyOf, EEditBody } from '../edit-body'
import { aCall } from './fixture'

const PATCH = [
  '--- a/a.ts',
  '+++ b/a.ts',
  '@@ -1,13 +1,13 @@',
  ' a',
  ' b',
  ' c',
  ' one',
  ' two',
  ' three',
  ' four',
  ' five',
  ' six',
  '-seven',
  '+SEVEN',
  ' eight',
  ' nine',
  ' ten',
  '',
].join('\n')

const numbered = (count: number) => Array.from({ length: count }, (_, i) => `l${i + 1}`).join('\n')

describe('editBodyOf', () => {
  it('collapses a settled diff into numbered hunks', () => {
    const body = editBodyOf(
      aCall({ name: 'edit', input: { path: 'a.ts' }, output: { diff: PATCH } }),
    )
    expect(body?.kind).toBe(EEditBody.Diff)
    if (body?.kind !== EEditBody.Diff) return
    expect(body).toMatchObject({ added: 1, removed: 1 })
    expect(body.hunks.flatMap((hunk) => hunk.lines.map((line) => line.kind))).toEqual([
      EDiffLine.Context,
      EDiffLine.Context,
      EDiffLine.Context,
      EDiffLine.Elision,
      EDiffLine.Context,
      EDiffLine.Context,
      EDiffLine.Context,
      EDiffLine.Removed,
      EDiffLine.Added,
      EDiffLine.Context,
      EDiffLine.Context,
      EDiffLine.Context,
    ])
    expect(body.hunks[0]?.lines[3]?.elided).toBe(3)
  })

  it('prefers the diff over the content a write dictated', () => {
    const body = editBodyOf(
      aCall({
        name: 'write',
        input: { path: 'a.ts', content: numbered(30) },
        output: { diff: PATCH },
      }),
    )
    expect(body?.kind).toBe(EEditBody.Diff)
  })

  it('shows the tail of dictated content while the call is pending', () => {
    const body = editBodyOf(
      aCall({
        name: 'write',
        input: { path: 'a.ts', content: `${numbered(30)}\n` },
        state: ECallState.Pending,
      }),
    )
    expect(body).toMatchObject({ kind: EEditBody.Content, firstLine: 11, total: 30 })
    if (body?.kind !== EEditBody.Content) return
    expect(body.text.split('\n')).toHaveLength(20)
    expect(body.text.startsWith('l11')).toBe(true)
  })

  it('shows the head of dictated content once settled without a diff', () => {
    const body = editBodyOf(
      aCall({ name: 'write', input: { path: 'a.ts', content: numbered(30) } }),
    )
    expect(body).toMatchObject({ kind: EEditBody.Content, firstLine: 1, total: 30 })
    if (body?.kind !== EEditBody.Content) return
    expect(body.text.endsWith('l20')).toBe(true)
  })

  it('shows the head, not the tail, while an edit waits for approval', () => {
    const body = editBodyOf(
      aCall({
        name: 'edit',
        input: { path: 'a.ts', newString: numbered(30) },
        state: ECallState.AwaitingApproval,
        note: 'write a.ts',
      }),
    )
    expect(body).toMatchObject({ kind: EEditBody.Content, firstLine: 1, total: 30 })
  })

  it('has no body when nothing was dictated and no patch came back', () => {
    expect(editBodyOf(aCall({ name: 'multi_edit', input: { path: 'a.ts' } }))).toBeUndefined()
  })
})
