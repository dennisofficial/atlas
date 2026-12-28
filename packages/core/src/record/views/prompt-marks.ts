import { EMessageOrigin, saidBy } from '../../events/body'
import type { RecordEvent, RecordEventType } from '../event'
import { oneLine } from '../../text/one-line'
import {
  EMPTY_VISIBILITY,
  isSurviving,
  isVisible,
  stepVisibility,
  type VisibilityState,
} from '../visibility'

export type PromptMark = { key: string; seq: number; preview: string; text: string }

export type PromptMarkFold = {
  marks: readonly PromptMark[]
  visibility: VisibilityState
}

export const PROMPT_TEXT_LIMIT = 800

export const PROMPT_PREVIEW_LIMIT = 120

export const PROMPT_EVENT_TYPES: readonly RecordEventType[] = [
  'user-said',
  'history-rewound',
  'history-summarised',
]

export const EMPTY_PROMPT_FOLD: PromptMarkFold = { marks: [], visibility: EMPTY_VISIBILITY }

export const promptMarkOf = (event: RecordEvent): PromptMark | undefined => {
  if (event.type !== 'user-said' || saidBy(event) !== EMessageOrigin.Operator) return undefined
  const preview = oneLine(event.text)
  if (preview === '') return undefined
  return {
    key: event.id,
    seq: event.seq,
    preview: preview.slice(0, PROMPT_PREVIEW_LIMIT),
    text: event.text.slice(0, PROMPT_TEXT_LIMIT),
  }
}

export const visiblePromptMarks = (fold: PromptMarkFold): readonly PromptMark[] =>
  fold.marks.filter((mark) => isVisible(fold.visibility, { seq: mark.seq, type: 'user-said' }))

export const shownPromptMarks = (fold: PromptMarkFold): readonly PromptMark[] =>
  fold.marks.filter((mark) => isSurviving(fold.visibility, { seq: mark.seq, type: 'user-said' }))

export const stepPromptMarks = (fold: PromptMarkFold, event: RecordEvent): PromptMarkFold => {
  const mark = promptMarkOf(event)
  const visibility = stepVisibility(fold.visibility, event)
  if (mark === undefined && visibility === fold.visibility) return fold
  return {
    marks: mark === undefined ? fold.marks : [...fold.marks, mark],
    visibility,
  }
}
