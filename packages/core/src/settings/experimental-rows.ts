import {
  PR_EDIT_MUTED_AUTHORS_FALLBACK,
  PR_EDIT_URGENT_AUTHORS_FALLBACK,
} from '../github/pr-edit-policy'
import { ESettingPage, type SettingDefinition } from './definition'
import { ESettingId } from './setting-id'
import { ESettingKind } from './value'

export const EXPERIMENTAL_ROWS: readonly SettingDefinition[] = [
  {
    id: ESettingId.GrillingCeremony,
    page: ESettingPage.Experimental,
    group: 'Planning',
    label: 'grilling ceremony',
    description:
      'With this on, a session plans feature-sized work by interviewing you first — walking the design tree one question at a time, recommending an answer with each, sharpening vague terminology, stress-testing edge cases, and checking your claims against the code, capturing every settled decision into the context folder as it goes. A localized fix with an obvious cause stays interview-free either way. Off by default while the ceremony proves itself.',
    kind: ESettingKind.Toggle,
    fallback: false,
  },
  {
    id: ESettingId.PrVerdictTiming,
    page: ESettingPage.Experimental,
    group: 'Pull requests',
    label: 'CI verdict timing',
    description:
      'When Atlas Cloud counts a pull request\u2019s checks as a verdict worth waking a parked sandbox for. Fail fast reports the first failed check the moment it lands, so a session parked on a green-or-nothing gate wakes as early as possible; settled waits until every check has finished and reports the outcome once. Fail fast is the default and matches what a live client already sees.',
    kind: ESettingKind.Choice,
    fallback: 'fail-fast',
    options: [
      { value: 'fail-fast', label: 'fail fast', detail: 'shipped' },
      { value: 'settled', label: 'settled', detail: 'wait for every check' },
    ],
  },
  {
    id: ESettingId.PrEditMutedAuthors,
    page: ESettingPage.Experimental,
    group: 'Pull requests',
    label: 'Muted edit authors',
    description:
      'Edits to pull request comments by these authors never reach a subscribed thread. Comma-separated GitHub logins; a bot\u2019s [bot] suffix is optional. Status bots that rewrite one comment on every deploy belong here.',
    kind: ESettingKind.Text,
    fallback: PR_EDIT_MUTED_AUTHORS_FALLBACK,
  },
  {
    id: ESettingId.PrEditUrgentAuthors,
    page: ESettingPage.Experimental,
    group: 'Pull requests',
    label: 'Urgent edit authors',
    description:
      'Edits to pull request comments by these authors wake a subscribed thread at once instead of arriving with the next batch of routine updates. Use it for review bots that report by editing one comment, such as chatgpt-codex-connector.',
    kind: ESettingKind.Text,
    fallback: PR_EDIT_URGENT_AUTHORS_FALLBACK,
  },
]
