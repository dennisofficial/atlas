import type { ReferenceGroupProse } from './reference-prose-types'

export const eventPolicyGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Event policy',
    intro:
      'An event policy decides what leaves the process. Apply it at the sink, and every event and stored row is rebuilt from the fields that cannot carry tool data or user text: identity, tool names and call ids, counts, status and the values you approve. The loop keeps its raw tool input for replay, and a transformed event carries a `policy` mark that every reader draws unchanged.',
    entries: [
      {
        name: 'EventPolicy',
        summary:
          'What may leave the process: tool inputs, tool results, reasoning, user messages and error text. An unset field uses the same default as the matching reader option, except `includeErrorText`, which defaults to `true`.',
        members: {
          includeToolInputs:
            'Keep every tool input, or return the value to show for one call. Default `false`, so the input is removed and marked withheld.',
          includeToolResults:
            'Keep every result and error, or return the value to show for one result. Default `false`, so the output is removed and the error is neutralised.',
          includeReasoning:
            'Keep the assistant’s reasoning parts and deltas. Default `false`. When `true`, reasoning is kept even if `includeAssistantText` is `false`, in both the live and stored projections.',
          includeUserMessages:
            'Keep `user-said` rows. A function returns the part that stands in for the message, and drops it when it returns `undefined`. Default `false`.',
          includeErrorText:
            'Keep error and failure messages: a run or turn failure, a tool error, an `error` chunk, a `stream-error`, and a workspace or wake reason. Default `true`. When `false`, each becomes a fixed neutral string so the failure status still renders.',
          includeAssistantText:
            'Keep assistant text, text deltas, sub-agent `intent` and `prose`, an approval or denial reason, a paused turn’s reason and an operator-input prompt. Default `true`. When `false`, a text part keeps its id and state with empty text, the prose fields are removed, and the event is marked `text: withheld`. A denied tool keeps its denied state, so a replay still renders it as denied rather than pending.',
          includePaths:
            'Keep file paths, cwd, roots, log and output paths, branch names and a branch’s head or base, remote names, worktree descriptors, an instruction file’s slot key, a resource fingerprint that embeds its directory, and service and operator-input URLs. Default `true`. A `pr-event` keeps its PR URL and repository in every mode.',
        },
      },
      {
        name: 'EventPolicyField',
        summary:
          'How the policy left one field: `summary` for a safe replacement the event still carries, or `withheld` for a field it removed.',
      },
      {
        name: 'EventPolicyMark',
        summary:
          'The `policy` field a transformed event carries, so a reader skips its own function and draws the value as it is.',
        members: {
          input: 'How the tool input was left, when it was touched.',
          result: 'How the tool result and error text were left, when it was touched.',
          userMessage: 'How the user message was left, when it was touched.',
          text: 'Set to `withheld` when assistant text or a prose field was removed.',
          part: 'The approved part that stands in for a summarised user message.',
        },
      },
      {
        name: 'eventPolicyMarkOf',
        summary:
          'Reads the `policy` mark of a row or a live event, or `undefined` when the event is raw.',
        members: {
          item: 'A stored row or a live event to inspect.',
        },
      },
      {
        name: 'WITHHELD_ERROR_TEXT',
        summary:
          'The neutral text that replaces a tool error, an `error` chunk, a `stream-error` and a failed run or turn message when `includeErrorText` is `false`.',
      },
      {
        name: 'applyEventPolicy',
        summary:
          'Build the egress transform for a policy: one function from a live event to zero or more events, plus `flush`. It holds nothing back, so `flush` returns an empty array.',
        members: {
          policy: 'The fields that may leave the process.',
        },
      },
      {
        name: 'applyEventPolicyToEvents',
        summary: 'Apply a policy to an array of recorded live events, as one egress would.',
        members: {
          args: 'The events to convert, in order, and the fields that may leave the process.',
        },
      },
      {
        name: 'applyEventPolicyToRows',
        summary:
          'Apply a policy to `agent.history()` rows, so a stored replay carries the same safe values without touching the loop’s own stored input.',
        members: {
          args: 'The stored thread rows to convert, in order, and the fields that may leave the process.',
        },
      },
    ],
  },
]
