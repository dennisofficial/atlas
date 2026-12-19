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
        name: 'UiStreamOptions',
        summary:
          'What `toUIMessageStream` includes in the stream, and the redactor it applies. Every `RestoreChatOptions` field is accepted, so a replay can match `restoreChat`.',
        members: {
          redact: 'Rewrite text, tool input and tool output before it reaches the UI.',
          status:
            'The thread status when replaying stored rows; an outstanding approval is found in the rows without it.',
          includeReasoning: 'Include assistant reasoning parts.',
          includeOtherLanes:
            'Accepted for parity with `restoreChat`; the stream carries assistant messages only, so it has no effect.',
          includeAttachments:
            'Accepted for parity with `restoreChat`; the stream carries assistant messages only, so it has no effect.',
          includeToolInputs:
            'Include tool call inputs other than the one a pending approval needs.',
          includeToolResults:
            'Include recorded tool results: `true`, or a function that returns the value to show.',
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
