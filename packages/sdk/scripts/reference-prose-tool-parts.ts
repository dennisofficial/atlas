import type { ReferenceGroupProse } from './reference-prose-types'

export const toolPartGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Tool parts',
    intro:
      'A tool-call UI reads one part shape from a live AI SDK stream and another from stored rows. These guards, titles, summaries and the diff parser work on both, so a renderer needs no per-tool glue. Input and output types come from the schemas the tools already use, not from a second copy.',
    entries: [
      {
        name: 'ToolPartOf',
        summary:
          'A live tool part narrowed to one tool. It is either a `tool-<name>` part or a `dynamic-tool` part, with the state union AI SDK uses: streaming, available, output, error, approval or denial.',
        members: {
          toolCallId: 'The id that pairs the call with its result.',
          title: 'A title a UI already put on the part. `toolTitleOf` reads the input instead.',
          providerExecuted: 'Set when the provider ran the call, not this loop.',
          state: 'Which stage of the call the part shows.',
          input: 'The parsed input, partial while it streams.',
          output: 'The output, present once the call succeeded.',
          errorText: 'Why the call failed, in the `output-error` state.',
          approval: 'The approval request or answer, when the call needed one.',
        },
      },
      {
        name: 'ToolApprovalPart',
        summary: 'The approval fields a tool part carries: its id, the answer and either reason.',
        members: {
          id: 'The approval id.',
          approved: 'The answer, when it has one yet.',
          requestReason: 'Why the tool asked.',
          reason: 'Why the person answered as they did.',
        },
      },
      {
        name: 'ToolCalledOf',
        summary: 'A stored `tool-called` row narrowed to one tool, with its parsed input.',
        members: {
          type: 'Always `tool-called`.',
          callId: 'The id that pairs the call with its result.',
          name: 'The tool name, narrowed to the one asked for.',
          input: 'The parsed input the call was made with.',
          ordinal: 'The call position in its step.',
          precedingParts: 'How many assistant parts came before the call.',
          cwd: 'The working directory the call ran in.',
          usage: 'The tokens the step had used.',
          id: 'The row id.',
          seq: 'The log position.',
          threadId: 'The thread the row belongs to.',
          runId: 'The run that wrote the row.',
          parentRunId: 'The parent run, for a sub-agent row.',
          depth: 'How deep the agent is below the session.',
          at: 'When the row was written, in ISO form.',
          epoch: 'The store epoch.',
          prevHash: 'The hash of the row before it.',
        },
      },
      {
        name: 'ToolResultOf',
        summary:
          'A stored `tool-result` row that succeeded, narrowed to one tool, with its output.',
        members: {
          type: 'Always `tool-result`.',
          callId: 'The id of the call this answers.',
          name: 'The tool name, narrowed to the one asked for.',
          output: 'The output the call returned.',
          modelText: 'The text the model saw for the result.',
          envelopeLane: 'The lane of any untrusted content the result carried.',
          envelopeSource: 'Where untrusted content came from.',
          envelopeBody: 'The untrusted content itself.',
          modelParts: 'File parts the model saw with the result.',
          error: 'Always absent on a successful result; a failed row is `ToolFailureOf`.',
          interrupted: 'Set when the turn was interrupted during the call.',
          discoveredTools: 'Tools the call made available to later steps.',
          usage: 'The tokens the step had used.',
          id: 'The row id.',
          seq: 'The log position.',
          threadId: 'The thread the row belongs to.',
          runId: 'The run that wrote the row.',
          parentRunId: 'The parent run, for a sub-agent row.',
          depth: 'How deep the agent is below the session.',
          at: 'When the row was written, in ISO form.',
          epoch: 'The store epoch.',
          prevHash: 'The hash of the row before it.',
        },
      },
      {
        name: 'ToolFailureOf',
        summary:
          'A stored `tool-result` row that failed, narrowed to one tool: it carries an error message and no output.',
        members: {
          type: 'Always `tool-result`.',
          callId: 'The id of the call this answers.',
          name: 'The tool name, narrowed to the one asked for.',
          error: 'Why the call failed, with its message.',
          output: 'Always absent on a failed row.',
          modelText: 'The text the model saw for the failure, when the loop recorded one.',
          envelopeLane: 'The lane of any untrusted content the result carried.',
          envelopeSource: 'Where untrusted content came from.',
          envelopeBody: 'The untrusted content itself.',
          modelParts: 'File parts the model saw with the result.',
          interrupted: 'Set when the turn was interrupted during the call.',
          discoveredTools: 'Tools the call made available to later steps.',
          usage: 'The tokens the step had used.',
          id: 'The row id.',
          seq: 'The log position.',
          threadId: 'The thread the row belongs to.',
          runId: 'The run that wrote the row.',
          parentRunId: 'The parent run, for a sub-agent row.',
          depth: 'How deep the agent is below the session.',
          at: 'When the row was written, in ISO form.',
          epoch: 'The store epoch.',
          prevHash: 'The hash of the row before it.',
        },
      },
      {
        name: 'ToolEventOf',
        summary:
          'One stored row for a tool: its call or a successful result, narrowed to one tool.',
      },
      {
        name: 'AnyToolEventOf',
        summary: 'A stored tool row narrowed to one tool, whether it succeeded or failed.',
      },
      {
        name: 'WrappedToolEventOf',
        summary: 'A legacy `{ type: "event", event }` envelope around a stored tool row.',
        members: {
          type: 'Always `event`.',
          event: 'The stored tool row the envelope wraps, successful or failed.',
        },
      },
      {
        name: 'isToolPart',
        summary:
          'True when a live part names this tool, carries a call id and a known state, and its input and output fit the tool schemas. It narrows `input` and `output`, the `output-error` state included. A streaming part validates the fields it already carries; an approval state must carry an approval with an id. Pass `{ state }` to narrow to that one state, so a completed call reads a complete input and its output with no check of its own.',
        members: {
          part: 'The UI part to check, from a live stream or a projected message.',
          name: 'The tool to narrow to.',
          options: 'The state to require. Without it, the narrowed type keeps every state.',
        },
      },
      {
        name: 'isToolEvent',
        summary:
          'True when a stored `tool-called` or a successful `tool-result` row names this tool, carries a call id, and its input or output fits the tool schema. The input is normalised with the schema defaults, so the narrowed type reads them. A failed result does not match; use `isToolFailure`.',
        members: {
          event: 'The stored row itself, not a wrapped remote event.',
          name: 'The tool to narrow to.',
        },
      },
      {
        name: 'isToolFailure',
        summary:
          'True when a stored `tool-result` row failed: it names this tool, carries a call id and an error with a message, and no valid output.',
        members: {
          event: 'The stored `tool-result` row.',
          name: 'The tool to narrow to.',
        },
      },
      {
        name: 'toolEventOf',
        summary:
          'The validated stored tool row inside a legacy `{ type: "event", event }` envelope, or the row itself, successful or failed.',
        members: {
          event: 'The stored row or the remote event that wraps one.',
          name: 'The tool to read.',
        },
      },
      {
        name: 'toolTitleOf',
        summary:
          'The one-line title of a call: its bash command, file path, grep or glob pattern, fetch url, search query or sub-agent brief. An MCP call reads as its server and tool. A withheld input gives the generic tool name, and a summarised input gives the summary.',
        members: {
          item: 'A live tool part, a stored tool call or result row, or a remote event that wraps one.',
        },
      },
      {
        name: 'toolGroupSummaryOf',
        summary:
          'One plain sentence for a whole group of calls, such as "ran 3 commands, read 1 file, edited 1 file, 1 failed". The finish call is left out, and an unknown tool counts as a tool call.',
        members: {
          items: 'The live parts or stored rows to count, in any order.',
        },
      },
      {
        name: 'parseUnifiedDiff',
        summary:
          'Read a unified diff, such as an edit result, into hunks of context, added and removed lines with their old and new line numbers. A no-newline marker is not a line and is skipped.',
        members: {
          diff: 'The diff text, starting at its `---` and `+++` header.',
        },
      },
      {
        name: 'EUnifiedDiffLine',
        summary:
          'What one parsed diff line is: unchanged context, a removed line or an added line.',
        members: {
          Context: 'A line both sides share.',
          Added: 'A line only the new text has.',
          Removed: 'A line only the old text has.',
        },
      },
      {
        name: 'UnifiedDiffLineKind',
        summary: 'The string values of `EUnifiedDiffLine`, as a union.',
      },
      {
        name: 'UnifiedDiffLine',
        summary:
          'One parsed diff line: its kind, its text without the marker, and its line numbers.',
        members: {
          kind: 'Whether the line is context, added or removed.',
          text: 'The line without its diff marker.',
          oldLine: 'Its line number in the old text, when it has one.',
          newLine: 'Its line number in the new text, when it has one.',
        },
      },
      {
        name: 'UnifiedDiffHunk',
        summary:
          'One parsed hunk: where it starts on each side, how many lines it covers, and its lines.',
        members: {
          oldStart: 'The first old line the hunk covers, 1-based.',
          oldLines: 'How many old lines the hunk covers.',
          newStart: 'The first new line the hunk covers, 1-based.',
          newLines: 'How many new lines the hunk covers.',
          lines: 'The hunk lines in order.',
        },
      },
    ],
  },
]
