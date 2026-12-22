import type { ReferenceGroupProse } from './reference-prose-types'

export const resumeTokenGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Resume tokens',
    intro:
      'A resumable stream writes a token on every frame. It names the message that began there, the store row its snapshot starts at, and the projection it belongs to.',
    entries: [
      {
        name: 'ResumeToken',
        summary:
          'An opaque resume token as written on every SSE frame: `a1.<position>.<rowCursor>.<fingerprint>`. Treat it as a string and send it back unchanged.',
      },
      {
        name: 'ParsedResumeToken',
        summary:
          'A parsed resume token: the chunk position, the snapshot row cursor and the projection fingerprint.',
        members: {
          position: 'The chunk position where the frame’s message began.',
          rowCursor:
            'The row cursor of the last row before the message’s snapshot. `0` replays from the start.',
          fingerprint: 'The hash of the projection version and options.',
        },
      },
      {
        name: 'resumeTokenOf',
        summary: 'Build a resume token from a position, a row cursor and a fingerprint.',
        members: {
          args: 'The chunk position, the snapshot row and the projection hash.',
          position: 'The chunk position of the message start.',
          rowCursor: 'The last row before its snapshot.',
          fingerprint: 'The projection hash.',
        },
      },
      {
        name: 'parseResumeToken',
        summary:
          'Parse a token, or answer `undefined` when it does not parse. A caller then replays the whole stream.',
        members: { value: 'The token string, or `undefined`.' },
      },
      {
        name: 'projectionFingerprintOf',
        summary:
          'Hash the projection version and the projection-relevant options. Functions and `redact` are hashed by presence, so pass `projectionKey` to distinguish versions of your own function.',
        members: {
          args: 'The projection options and the consumer key.',
          options: 'The UI stream options.',
          projectionKey: 'A string that changes when your own function changes.',
        },
      },
    ],
  },
]
