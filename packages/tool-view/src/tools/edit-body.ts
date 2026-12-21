import { collapseUnchanged, type DiffHunk } from '@dltech/atlas-core'

import { ECallState, type ToolCall } from '../tool-runs'
import { dictatedContentOf, diffOf } from './reading'

const BODY_LINES = 20
const DIFF_CONTEXT = 3

export enum EEditBody {
  Diff = 'diff',
  Content = 'content',
}

export type EditBody =
  | { kind: EEditBody.Diff; added: number; removed: number; hunks: readonly DiffHunk[] }
  | { kind: EEditBody.Content; text: string; firstLine: number; total: number }

function contentBodyOf(call: ToolCall): EditBody | undefined {
  const text = dictatedContentOf(call)
  if (text === undefined) return undefined

  const all = text.replace(/\n$/, '').split('\n')
  const running = call.state === ECallState.Pending
  const shown = running ? all.slice(-BODY_LINES) : all.slice(0, BODY_LINES)
  return {
    kind: EEditBody.Content,
    text: shown.join('\n'),
    firstLine: running ? all.length - shown.length + 1 : 1,
    total: all.length,
  }
}

export function editBodyOf(call: ToolCall): EditBody | undefined {
  if (call.state === ECallState.Ok) {
    const diff = diffOf(call)
    if (diff !== null) {
      return {
        kind: EEditBody.Diff,
        added: diff.added,
        removed: diff.removed,
        hunks: diff.hunks.map((hunk) => collapseUnchanged({ hunk, context: DIFF_CONTEXT })),
      }
    }
  }

  return contentBodyOf(call)
}
