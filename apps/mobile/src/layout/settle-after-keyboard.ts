const KEYBOARD_OVERSCROLL_SLACK = 120

export enum ESettle {
  None = 'none',
  Top = 'top',
  End = 'end',
}

export const settleOf = ({
  offset,
  content,
  viewport,
  top,
}: {
  offset: number
  content: number
  viewport: number
  top: number
}): ESettle => {
  if (content + top <= viewport) return offset > 1 - top ? ESettle.Top : ESettle.None
  return offset > content - viewport + KEYBOARD_OVERSCROLL_SLACK ? ESettle.End : ESettle.None
}
