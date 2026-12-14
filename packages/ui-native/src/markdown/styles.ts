import {
  READING_HEADING_LEADING,
  READING_LEADING,
  radius,
  readingRole,
  space,
} from '@dltech/atlas-ui/tokens'
import { StyleSheet } from 'react-native'

import { EFontWeight, ETextRole, ETextTone } from '../text-style'

export interface IInlineStyle {
  size: ETextRole
  weight: EFontWeight
  tone: ETextTone
  uppercase?: boolean
  leading?: number
}

export const BODY: IInlineStyle = {
  size: readingRole.body,
  weight: EFontWeight.Regular,
  tone: ETextTone.Foreground,
  leading: READING_LEADING,
}

export const LIST_INDENT = space(5)
export const LIST_GAP = space(1)
export const LIST_TEXT_INDENT = space(1)
export const BLOCK_GAP = space(4)
export const INLINE_CODE_SCALE = 0.9

export const FALLBACK_HEADING = {
  size: ETextRole.Xs,
  weight: EFontWeight.Medium,
  tone: ETextTone.Muted,
}

export const HEADINGS = [
  {
    size: readingRole.h1,
    weight: EFontWeight.Semibold,
    tone: ETextTone.Foreground,
    leading: READING_HEADING_LEADING,
  },
  {
    size: readingRole.h2,
    weight: EFontWeight.Semibold,
    tone: ETextTone.Primary,
    leading: READING_HEADING_LEADING,
  },
  {
    size: readingRole.h3,
    weight: EFontWeight.Semibold,
    tone: ETextTone.Foreground,
    leading: READING_HEADING_LEADING,
  },
  {
    size: readingRole.h4,
    weight: EFontWeight.Medium,
    tone: ETextTone.Foreground,
    leading: READING_HEADING_LEADING,
  },
  {
    size: readingRole.h5,
    weight: EFontWeight.Medium,
    tone: ETextTone.Muted,
    leading: READING_HEADING_LEADING,
  },
  {
    size: readingRole.h6,
    weight: EFontWeight.Medium,
    tone: ETextTone.Muted,
    leading: READING_HEADING_LEADING,
  },
] as const

export const styles = StyleSheet.create({
  root: {
    gap: BLOCK_GAP,
  },
  fill: { flex: 1 },
  em: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  spoken: { opacity: 0.55 },
  skipped: {
    borderRadius: radius(1),
    borderWidth: 1,
    gap: space(1),
    padding: space(1),
  },
  uppercase: { textTransform: 'uppercase' },
  blockGap: { fontSize: 1, lineHeight: BLOCK_GAP },
  list: {
    gap: LIST_GAP,
    paddingLeft: LIST_INDENT,
  },
  listRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
  },
  marker: {
    marginLeft: -LIST_INDENT,
    textAlign: 'right',
    width: LIST_INDENT,
  },
  listText: {
    paddingLeft: LIST_TEXT_INDENT,
  },
  code: {
    borderRadius: radius(1),
    borderWidth: 1,
    overflow: 'hidden',
  },
  codeHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    justifyContent: 'space-between',
    paddingLeft: space(2.5),
    paddingRight: space(1),
    paddingTop: space(1),
  },
  codeBody: {
    paddingHorizontal: space(2.5),
    paddingVertical: space(2.5),
  },
  table: {
    borderRadius: radius(1),
    borderWidth: 1,
    overflow: 'hidden',
  },
  tableRow: {
    flexDirection: 'row',
    gap: space(3),
    paddingHorizontal: space(3),
    paddingVertical: space(2),
  },
  quote: {
    borderLeftWidth: 2,
    gap: BLOCK_GAP,
    paddingLeft: space(4),
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    marginVertical: space(6),
  },
})
