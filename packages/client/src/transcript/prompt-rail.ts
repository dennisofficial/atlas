import type { PromptMark } from '@dltech/atlas-core'

import { EEntryKind, type TranscriptEntry } from './transcript-model'

export type { PromptMark }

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
    return [{ key: entry.key, seq: 0, preview, text: entry.text.trim() }]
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

export function railPlaceOf(params: { offsets: readonly number[]; anchor: number }): number {
  const { offsets, anchor } = params
  const next = offsets.findIndex((offset) => offset > anchor)
  if (next === 0) return 0
  if (next < 0) return Math.max(0, offsets.length - 1)
  const start = offsets[next - 1] ?? 0
  const end = offsets[next] ?? start
  const span = end - start
  return next - 1 + (span <= 0 ? 0 : (anchor - start) / span)
}

export function railFocusOf(params: {
  offsets: readonly number[]
  anchor: number
  reach?: number
}): number[] {
  const place = railPlaceOf({ offsets: params.offsets, anchor: params.anchor })
  const reach = params.reach ?? 1.5
  return params.offsets.map((_, index) => Math.max(0, 1 - Math.abs(index - place) / reach))
}

export function steppedMarkKey(params: {
  marks: readonly PromptMark[]
  offsets: readonly number[]
  ends: readonly number[]
  anchor: number
  step: EPromptStep
}): string | undefined {
  const { marks, offsets, ends, anchor, step } = params
  if (step === EPromptStep.Previous) {
    const index = ends.findLastIndex((end) => end <= anchor)
    return index < 0 ? undefined : marks[index]?.key
  }
  const index = offsets.findIndex((offset) => offset > anchor)
  return index < 0 ? undefined : marks[index]?.key
}
