import type { ReferenceGroupProse } from './reference-prose-types'

export const truncateGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Event truncation',
    intro:
      'A receiver refuses a body past its limit, and a single stored row can be larger than one body. A sink cuts long strings, long lists and deep values before it posts, so the event fits; `isTruncated` and `truncationOf` read the marker the cut leaves.',
    entries: [
      {
        name: 'EventTruncationOptions',
        summary: 'The two byte limits every sink applies after the policy and the redactor.',
        members: {
          maxStringBytes: 'The most escaped JSON bytes one string may keep. Defaults to 64 KiB.',
          maxEventBytes:
            'The most serialized bytes one event may take. Fields are cut further until it fits. Defaults to 256 KiB.',
        },
      },
      {
        name: 'isTruncated',
        summary:
          'Whether a sink cut this value. A cut string ends with a `… [truncated: N bytes]` marker, a cut list carries one marker item, a cut object carries one `$truncated` marker key, and a value past the depth cap is replaced by the marker.',
        members: {
          value: 'The field a reader received from a batch or a stored row.',
        },
      },
      {
        name: 'truncationOf',
        summary:
          'The original JSON size in bytes of a value a sink cut, or `undefined` for a whole value.',
        members: {
          value: 'The field a reader received from a batch or a stored row.',
        },
      },
    ],
  },
]
