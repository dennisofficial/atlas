import { toCallId } from '@dltech/atlas-core'
import { ECallState, type ToolCall } from '@dltech/atlas-client/transcript'

import { toolCallItemOf } from '../data/transcript-tools'
import { ToolRow } from './transcript-tool-row'

export default {
  title: 'Threads/Transcript edit rows',
  parameters: { layout: 'padded' },
}

const callOf = (extra: Partial<ToolCall> & { id: string }): ToolCall => ({
  callId: toCallId(extra.id),
  name: 'edit',
  input: { path: 'src/store/turn-folds.ts' },
  output: {
    path: 'src/store/turn-folds.ts',
    diff: '--- a/src/store/turn-folds.ts\n+++ b/src/store/turn-folds.ts\n@@ -1,3 +1,4 @@\n const one = 1\n-const two = 1\n+const two = 2\n+const three = 3\n const last = 9\n',
  },
  modelText: '',
  state: ECallState.Ok,
  note: null,
  at: '2026-12-25T10:00:00.000Z',
  settledAt: '2026-12-25T10:00:02.000Z',
  attachments: [],
  ...extra,
})

const CALLS: readonly ToolCall[] = [
  callOf({
    id: 'read',
    name: 'read',
    input: { path: 'src/store/turn-folds.ts' },
    output: { path: 'src/store/turn-folds.ts', lines: 4 },
    modelText: '1\tconst one = 1',
  }),
  callOf({ id: 'edit' }),
  callOf({
    id: 'created',
    name: 'write',
    input: { path: 'src/store/fresh.ts', content: 'export const fresh = true\n' },
    output: { path: 'src/store/fresh.ts', created: true, bytes: 26 },
  }),
  callOf({
    id: 'writing',
    name: 'write',
    input: { path: 'src/store/next.ts', content: 'export const next = ' },
    output: undefined,
    state: ECallState.Pending,
    settledAt: null,
  }),
]

const rowsWith = (onOpenChanges: ((path: string) => void) | null) => (
  <div className="flex max-w-2xl flex-col gap-2">
    {CALLS.map((call) => (
      <ToolRow key={call.callId} call={toolCallItemOf(call)} onOpenChanges={onOpenChanges} />
    ))}
  </div>
)

export const WithChanges = { render: () => rowsWith(() => undefined) }

export const WithoutChanges = { render: () => rowsWith(null) }
