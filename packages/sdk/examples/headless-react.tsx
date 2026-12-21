import { useState } from 'react'

import {
  ToolCall,
  ToolGroup,
  cloudFormatter,
  useToolCalls,
  type ToolDecision,
  type ToolFormatter,
  type ToolView,
} from '@byatlas/agent-sdk/tool-view/react'

const formatter: ToolFormatter = {
  ...cloudFormatter,
  state: (view) => (view.failed ? 'Failed' : cloudFormatter.state(view)),
  elapsed: (ms) => `${(ms / 1000).toFixed(1)} s`,
}

type ToolCallsProps = {
  messages: readonly unknown[]
  onDecision: (decision: ToolDecision) => void
}

export function ToolCalls({ messages, onDecision }: ToolCallsProps) {
  const views = useToolCalls(messages)
  if (views.length === 0) return null

  return (
    <ToolGroup.Root views={views} formatter={formatter} onDecision={onDecision}>
      <ToolGroup.Summary className="border-b pb-2 text-sm text-neutral-500" />
      <ol className="divide-y">
        {views.map((view) => (
          <li key={view.callId}>
            <ToolCall.Root view={view}>
              <ToolCall.Trigger
                className="flex w-full items-center gap-2 py-2 text-left data-[state=failed]:text-red-600"
                data-testid={view.callId}
              >
                <ToolCall.Title className="font-medium" />
                <ToolCall.Target className="truncate text-neutral-500" />
                <ToolCall.Stats className="ml-auto tabular-nums" />
                <ToolCall.Elapsed />
              </ToolCall.Trigger>
              <ToolCall.Content className="space-y-2 pb-3">
                <ToolCall.Diff
                  renderLine={(line) => (
                    <div data-line={line.kind} className="font-mono text-xs">
                      {line.text}
                    </div>
                  )}
                />
                <ToolCall.Output excerpt={12} className="overflow-x-auto text-xs" />
                <ToolCall.Approval className="rounded border p-2">
                  <span className="text-sm">This call needs an answer.</span>
                  <ToolCall.Approve asChild>
                    <button type="button" className="rounded bg-neutral-900 px-3 py-1 text-white">
                      Approve
                    </button>
                  </ToolCall.Approve>
                  <ToolCall.Deny asChild>
                    <button type="button" className="rounded border px-3 py-1">
                      Deny
                    </button>
                  </ToolCall.Deny>
                </ToolCall.Approval>
              </ToolCall.Content>
            </ToolCall.Root>
          </li>
        ))}
      </ol>
    </ToolGroup.Root>
  )
}

export function OpenCall({ view }: { view: ToolView }) {
  const [open, setOpen] = useState(view.live)

  return (
    <ToolCall.Root view={view} open={open} onOpenChange={setOpen}>
      <ToolCall.Trigger asChild>
        <button type="button" className="flex gap-2">
          <ToolCall.Title />
          <ToolCall.Status />
        </button>
      </ToolCall.Trigger>
      <ToolCall.Content>
        <ToolCall.Output />
      </ToolCall.Content>
    </ToolCall.Root>
  )
}

export const decide = (decision: ToolDecision): { callId: string; approved: boolean } => ({
  callId: decision.approval.callId,
  approved: decision.approved,
})
