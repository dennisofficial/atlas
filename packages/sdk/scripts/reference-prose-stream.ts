import type { ReferenceGroupProse } from './reference-prose-types'

export const streamGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'UI streams and redaction',
    intro:
      'Draw an Atlas run with the AI SDK UI, from a live agent, a stored thread or a remote event stream. Redaction keeps named secrets out of the store, the UI and the wire.',
    entries: [
      {
        name: 'toUIMessageStream',
        members: {
          events: 'Stored thread rows as an array, or a live or remote event iterable.',
          options: 'What to include, the thread status for a replay, and the redactor.',
        },
        summary:
          'Turn stored thread rows or a live event stream into AI SDK UI message chunks. Pass an array of rows to replay a thread, or an async iterable such as `agent.events()` to follow a run.',
        exampleFile: 'ui-stream',
      },
      {
        name: 'uiMessagesOf',
        members: {
          events: 'Stored thread rows as an array, or a live or remote event iterable.',
          options: 'What to include, the thread status for a replay, and the redactor.',
        },
        summary:
          "Read stored rows, stored remote events or a live stream to the end, and return the final `ChatMessage[]` for a server render or a transcript restore. The messages match `restoreChat` for the same thread and options, real `role: 'user'` messages included.",
      },
      {
        name: 'liveEvents',
        members: {
          agent: 'The agent whose events to follow.',
          options: 'How many turns to follow.',
        },
        summary:
          "The agent's live events, ending when the current turn ends. `agent.events()` never ends on its own, so a route uses this.",
      },
      {
        name: 'LiveEventsOptions',
        summary: 'How many turns `liveEvents` follows.',
      },
      {
        name: 'uiMessageStreamResponse',
        members: {
          events: 'Stored thread rows as an array, or a live or remote event iterable.',
          options: 'What to include, the thread status for a replay, and the redactor.',
        },
        summary:
          'The same chunks as a ready `Response`, with the AI SDK UI message stream headers. Return it from a route handler.',
      },
      {
        name: 'resumableUIMessageStream',
        members: {
          events:
            'The whole event log as an async iterable, such as `eventSource({ stored, live })`. An array of thread rows throws `SdkInputError`.',
          options:
            'What to include, the redactor, and the resume point the page sent back. A resume point replays the whole log and sends chunks from that position.',
        },
        summary:
          'Turn a whole event log into UI message chunks that each carry the position of the message they belong to. The stream is a prefix-stable projection of the log: it holds a queued user marker until a message opens, adds no end-of-stream chunks, and carries a failed turn or a `stream-error` as `metadata.error` rather than an `error` chunk, which would stop `useChat`. So a reconnect from any position rebuilds the same message. Use it for the reconnect `GET`, not for the `POST` that sends a message.',
      },
      {
        name: 'resumableUIMessageStreamResponse',
        members: {
          events:
            'The whole event log as an async iterable, such as `eventSource({ stored, live })`. An array of thread rows throws `SdkInputError`.',
          options: 'What to include, the redactor, and the resume point the page sent back.',
        },
        summary:
          'The same chunks as a ready `Response`, one `id:` frame per chunk and a final `[DONE]`. The `id:` is the position where the chunk’s message began, which a client sends back as `Last-Event-ID`.',
      },
      {
        name: 'ResumableUiStreamOptions',
        summary:
          'What `resumableUIMessageStream` and `resumableUIMessageStreamResponse` accept: every `UiStreamOptions` field, plus the resume point.',
        members: {
          resumeFrom:
            'The position the page sent back: the stream starts again at the message that began there. A negative or non-integer value throws `SdkInputError`. Defaults to `0`, a full replay. Only valid for the same options and SDK version, and only when the live tail reads the same store.',
        },
      },
      {
        name: 'ResumableUiChunk',
        summary:
          'One UI message chunk and the position of the message it belongs to. The position is also the frame’s SSE `id:`.',
        members: {
          chunk: 'The AI SDK chunk.',
          resumeFrom:
            'The 0-based position where the chunk’s message began. Send it back to replay that message.',
        },
      },
      {
        name: 'ResumableUiSource',
        summary:
          'What the resumable helpers read: the events of one stream in log order, as an async iterable such as `eventSource({ stored, live })`.',
      },
      {
        name: 'resumeFromOf',
        members: {
          request:
            'The route’s `Request`. The `Last-Event-ID` header is read first, then the `resumeFrom` query parameter.',
        },
        summary:
          'The resume point a request asks for. A missing or malformed value gives `0`, which is a safe full replay for `useChat`.',
      },
      {
        name: 'resumePointOf',
        members: {
          events:
            'The stored events as a finite async iterable, such as `eventSource({ stored })`. An array of thread rows throws `SdkInputError`.',
          options: 'What to include and the redactor: pass the same options as the stream route.',
          projectionKey: 'A string that changes when your own `redact` or option function changes.',
        },
        summary:
          'Read a finite log to its end and return the messages a reload draws, plus the start of the last one: the page shows `messages` and reconnects with `resumeFrom`, which replaces that last message.',
      },
      {
        name: 'ResumePoint',
        summary: 'What `resumePointOf` returns: a server render’s messages and its resume point.',
        members: {
          messages:
            'The UI messages `readUIMessageStream` builds from the whole log, one entry per message identity, each as its last snapshot.',
          resumeFrom:
            'The position where the last message began; `0` when the log drew no message.',
        },
      },
      {
        name: 'UiStreamOptions',
        summary:
          'What `toUIMessageStream` includes in the stream, and the redactor it applies. Every `RestoreChatOptions` field is accepted, so a replay can match `restoreChat`.',
        members: {
          redact: 'Rewrite text, tool input and tool output before it reaches the UI.',
          status:
            'The thread status when replaying stored rows; an outstanding approval is found in the rows without it.',
          includeReasoning: 'Include assistant reasoning parts.',
          includeOtherLanes:
            'Include `user-said` rows from lanes other than the operator’s, as `restoreChat` does, and carry their markers too.',
          includeAttachments:
            'Accepted for parity with `restoreChat`; a marker carries the message text, not its files.',
          includeToolInputs:
            'Show tool call inputs other than the one a pending approval needs: `true`, or a function that returns the value to show.',
          includeToolResults:
            'Include recorded tool results: `true`, or a function that returns the value to show.',
          includeUserMessages:
            'Carry every delivered user message on the live stream as a data part in event order: `true`, or a function that names the part and its data. It does not change `uiMessagesOf`, which always returns real user messages.',
        },
      },
      {
        name: 'laneDraftOf',
        summary:
          'The `user-said` draft a `send` or `enqueue` message becomes before the loop stores it: plain text stays in the operator lane, and an object adds its lane and sender. Use it when you write the message yourself, such as a pull that stores one inbox row per received message.',
        members: {
          input:
            'What `send` and `enqueue` accept: plain text, or an object with text, lane, sender and a request id.',
        },
      },
      {
        name: 'StreamedUserMessage',
        summary:
          'One delivered user message as the stream carries it. The default marker sends it as the data of a `data-user-message` part.',
        members: {
          id: 'The stored event id, which is also the marker part id, so a client reconciles it with `restoreChat`.',
          lane: 'The lane the message arrived on, or `undefined` for the operator.',
          text: 'The message text, after redaction.',
          from: 'The sender a bridged message names, after redaction.',
          receivedAt: 'The time the agent accepted the message, as an ISO string.',
          requestId:
            'The id the sender gave the message, such as the inbox message id a pull used as its idempotency key. `undefined` when the sender gave none.',
        },
      },
      {
        name: 'UserMessagePart',
        summary:
          'The data part a user message becomes. Name it with a `data-` prefix so the AI SDK keeps it as a data part of the message it falls in.',
        members: {
          type: 'The part type, which must start with `data-`.',
          id: 'The part id. Use the message id so a re-render updates the same part.',
          data: 'What the part carries, such as the message text and its lane.',
        },
      },
      {
        name: 'UiEvent',
        summary:
          'One live agent event, or one stored thread row. A remote event is the same object after JSON.',
      },
      {
        name: 'UiStreamSource',
        summary:
          'What `toUIMessageStream` and `uiMessageStreamResponse` accept: stored rows, or an iterable of events. Only `type` is read, so an event parsed from JSON fits.',
      },
      {
        name: 'redactSecrets',
        members: {
          options: 'The known values, extra patterns and the placeholder.',
        },
        summary:
          'Build a redactor from the exact secret values you know and the common credential shapes. Use it in `createAgent` and in `toUIMessageStream`.',
        exampleFile: 'redaction',
      },
      {
        name: 'redactValues',
        members: { values: 'The exact secret values to remove.' },
        summary: 'A redactor for a list of secret values.',
      },
      {
        name: 'Redact',
        summary: 'Rewrite one value before it reaches the store, the UI or the wire.',
        members: {
          value: 'The text, tool input or tool output to rewrite.',
          context: 'What the value is, and the tool that produced it.',
        },
      },
      {
        name: 'RedactContext',
        summary: 'What a redactor is looking at.',
        members: {
          kind: 'Text, reasoning, tool input or tool output.',
          toolName: 'The tool that produced a tool input or output.',
        },
      },
      {
        name: 'RedactKind',
        summary: 'The four places a redactor is applied.',
      },
      {
        name: 'RedactSecretsOptions',
        summary: 'The values, extra patterns and placeholder for `redactSecrets`.',
        members: {
          values: 'The exact values you know are secret, such as the tokens in your environment.',
          patterns: 'Extra patterns, applied after the built-in credential shapes.',
          placeholder: 'What a match becomes. Defaults to `[redacted]`.',
        },
      },
      {
        name: 'SecretPattern',
        members: {
          pattern: 'The expression to find.',
          replacement: 'What each match becomes.',
        },
        summary: 'A pattern and its replacement.',
      },
      {
        name: 'SECRET_PATTERNS',
        summary: 'The credential shapes every redactor removes, whether or not you know the value.',
      },
      {
        name: 'noRedaction',
        members: {
          value: 'The value to keep.',
          context: 'What the value is.',
        },
        summary: 'A redactor that keeps every value, for when redaction is off.',
      },
    ],
  },
]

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
