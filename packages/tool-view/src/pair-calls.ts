import { settled, type ToolCallInput } from './tool-runs'

/** The identity a call row shares with its later result, error or denial row. */
export const pairedKeyOf = (call: ToolCallInput): string => `${call.threadId ?? ''}:${call.callId}`

export const mergedCall = (first: ToolCallInput, later: ToolCallInput): ToolCallInput => ({
  ...first,
  output: later.output,
  modelText: later.modelText.length > 0 ? later.modelText : first.modelText,
  state: settled(later) ? later.state : first.state,
  note: later.note ?? first.note,
  settledAt: later.settledAt ?? later.at ?? first.settledAt,
})
