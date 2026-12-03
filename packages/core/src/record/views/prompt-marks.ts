import { EMessageOrigin, saidBy } from '../../events/body'
import type { RecordEvent, RecordEventType } from '../event'

export type PromptMark = { key: string; seq: number; preview: string; text: string }

export const PROMPT_TEXT_LIMIT = 800

export const PROMPT_PREVIEW_LIMIT = 120

export const PROMPT_EVENT_TYPES: readonly RecordEventType[] = [
  'user-said',
  'history-rewound',
  'history-summarised',
]

export const promptPreviewOf = (text: string): string => text.replace(/\s+/g, ' ').trim()

export const promptMarkOf = (event: RecordEvent): PromptMark | undefined => {
  if (event.type !== 'user-said' || saidBy(event) !== EMessageOrigin.Operator) return undefined
  const preview = promptPreviewOf(event.text)
  if (preview === '') return undefined
  return {
    key: event.id,
    seq: event.seq,
    preview: preview.slice(0, PROMPT_PREVIEW_LIMIT),
    text: event.text.slice(0, PROMPT_TEXT_LIMIT),
  }
}

export const stepPromptMarks = (
  marks: readonly PromptMark[],
  event: RecordEvent,
): readonly PromptMark[] => {
  const mark = promptMarkOf(event)
  if (mark !== undefined) return [...marks, mark]
  if (event.type === 'history-rewound') return marks.filter((held) => held.seq <= event.toSeq)
  if (event.type === 'history-summarised')
    return marks.filter((held) => held.seq < event.fromSeq || held.seq > event.throughSeq)
  return marks
}
