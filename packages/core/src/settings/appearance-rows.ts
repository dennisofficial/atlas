import { ESettingPage, ESettingStorage, type SettingDefinition } from './definition'
import { ESettingId } from './setting-id'
import { ESettingKind } from './value'

export const APPEARANCE_ROWS: readonly SettingDefinition[] = [
  {
    id: ESettingId.Accent,
    page: ESettingPage.Appearance,
    storage: ESettingStorage.Local,
    group: 'Colour',
    label: 'Accent',
    description:
      'The one hue that carries the harness through the whole app: block marks, the composer rail, the caret and inline code.',
    kind: ESettingKind.Choice,
    fallback: 'graphite',
    options: [
      { value: 'graphite', label: 'graphite', detail: 'shipped' },
      { value: 'sky', label: 'sky' },
      { value: 'clay', label: 'clay' },
      { value: 'slate', label: 'slate' },
      { value: 'moss', label: 'moss' },
      { value: 'plum', label: 'plum' },
    ],
  },
  {
    id: ESettingId.BlockPadding,
    page: ESettingPage.Appearance,
    storage: ESettingStorage.Local,
    group: 'Density',
    label: 'Block padding',
    description:
      'How much room a banded slab spends on its own chrome: code fences, diffs and failed turns. Comfort opens the band on a half row of its own and seams it off the body below; compact starts on the header row and runs straight into the content.',
    kind: ESettingKind.Choice,
    fallback: 'comfort',
    options: [
      { value: 'comfort', label: 'comfort', detail: 'shipped' },
      { value: 'compact', label: 'compact' },
    ],
  },
  {
    id: ESettingId.ComposerEdge,
    page: ESettingPage.Appearance,
    storage: ESettingStorage.Local,
    group: 'Composer',
    label: 'Composer edge',
    description:
      'How the draft separates itself from the transcript above it. Slab gives the composer a darker ground of its own and opens it on a half row, marked down the left by the accent rail. Bordered drops that second ground and draws a thin accent frame on all four sides instead, with the session title set into the top edge. Claude keeps those two rules and drops the sides, leading the draft with a prompt caret at the margin.',
    kind: ESettingKind.Choice,
    fallback: 'slab',
    options: [
      { value: 'slab', label: 'slab', detail: 'shipped' },
      { value: 'bordered', label: 'bordered' },
      { value: 'claude', label: 'claude' },
    ],
  },
  {
    id: ESettingId.Logo,
    page: ESettingPage.Appearance,
    storage: ESettingStorage.Local,
    group: 'Logo',
    label: 'Logo',
    description:
      'Which logo the home screen and the boot curtain draw. Wordmark is the mark beside the word atlas, and falls back to a one-line ⏺ atlas on a narrow terminal. Mark draws the Λ alone, smaller, and leaves the slot empty when the terminal is too narrow for it.',
    kind: ESettingKind.Choice,
    fallback: 'mark',
    options: [
      { value: 'mark', label: 'mark', detail: 'shipped' },
      { value: 'wordmark', label: 'wordmark' },
    ],
  },
]
