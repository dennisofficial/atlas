import { toCallId } from '@dltech/atlas-core'
import { ECallState, type ToolCall } from '@dltech/atlas-client/transcript'

import { toolCallItemOf } from '../data/transcript-tools'
import { ToolRow } from './transcript-tool-row'

const meta = {
  title: 'Threads/Transcript tool rows',
  parameters: { layout: 'fullscreen' },
}

export default meta

const open = (args: {
  id: string
  name: string
  input: Record<string, unknown>
  waiting?: boolean
}): ToolCall => ({
  callId: toCallId(args.id),
  name: args.name,
  input: args.input,
  output: undefined,
  modelText: '',
  state: ECallState.Pending,
  note: null,
  at: '2026-12-25T05:51:21.732Z',
  settledAt: null,
  attachments: [],
  ...(args.waiting === true ? { waiting: true } : {}),
})

const CALLS: readonly ToolCall[] = [
  open({
    id: 'c1',
    name: 'bash',
    input: {
      command: 'bun test',
      description: 'Lint, typecheck and test touched packages and clients',
    },
  }),
  open({
    id: 'c2',
    name: 'read',
    input: { path: '.github/pull_request_template.md' },
    waiting: true,
  }),
  open({
    id: 'c3',
    name: 'grep',
    input: { pattern: '"@dltech/atlas-tool-view"' },
    waiting: true,
  }),
  open({
    id: 'c4',
    name: 'edit',
    input: { path: 'README.md' },
    waiting: true,
  }),
  open({
    id: 'c5',
    name: 'mcp__linear__UpdateIssue',
    input: {},
    waiting: true,
  }),
]

export const HeldCalls = {
  render: () => (
    <div className="mx-auto flex max-w-3xl flex-col px-4 py-6">
      {CALLS.map((call) => (
        <ToolRow key={call.callId} call={toolCallItemOf(call)} onOpenChanges={null} />
      ))}
    </div>
  ),
}
