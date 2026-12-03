import { EEntryKind, type TranscriptEntry } from './transcript-model'

export type PromptMark = { key: string; preview: string }

export enum EPromptStep {
  Previous = 'previous',
  Next = 'next',
}

export function promptPreviewOf(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function promptMarksOf(entries: readonly TranscriptEntry[]): PromptMark[] {
  return entries.flatMap((entry) => {
    if (entry.kind !== EEntryKind.OperatorSaid) return []
    const preview = promptPreviewOf(entry.text)
    if (preview === '') return []
    return [{ key: entry.key, preview }]
  })
}

export function railPositionsOf(params: { offsets: readonly number[]; total: number }): number[] {
  if (params.total <= 0) return params.offsets.map(() => 0)
  return params.offsets.map((offset) => Math.min(1, Math.max(0, offset / params.total)))
}

export function railRowsOf(params: { positions: readonly number[]; rows: number }): number[] {
  const last = Math.max(0, params.rows - 1)
  return params.positions.map((position) => Math.round(position * last))
}

export function steppedMarkKey(params: {
  marks: readonly PromptMark[]
  offsets: readonly number[]
  viewTop: number
  step: EPromptStep
}): string | undefined {
  const { marks, offsets, viewTop, step } = params
  if (step === EPromptStep.Previous) {
    const index = offsets.findLastIndex((offset) => offset < viewTop)
    return index < 0 ? undefined : marks[index]?.key
  }
  const index = offsets.findIndex((offset) => offset > viewTop)
  return index < 0 ? undefined : marks[index]?.key
}
