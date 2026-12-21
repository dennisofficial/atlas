'use client'

import {
  ECallKind,
  ECallState,
  EDetail,
  EMeasureKind,
  ETone,
  EToolClass,
  ETargetKind,
  type ToolView,
} from '@byatlas/agent-sdk/tool-view'
import { useToolCalls } from '@byatlas/agent-sdk/tool-view/react'

import { ToolCallCard } from '@/components/atlas/tool-call'
import { ToolGroupCard } from '@/components/atlas/tool-group'

const view: ToolView = {
  callId: 'call-fixture',
  threadId: undefined,
  name: 'bash',
  kind: ECallKind.Shell,
  class: EToolClass.External,
  gather: null,
  state: ECallState.Ok,
  tone: ETone.Ok,
  target: { kind: ETargetKind.Shell, value: 'bun test' },
  label: 'bun test',
  path: undefined,
  measure: { kind: EMeasureKind.None },
  failed: false,
  metric: null,
  detail: { kind: EDetail.Output, lines: ['Checked 12 files.'] },
  mcp: undefined,
  approval: undefined,
  elapsedMs: 1200,
  live: false,
}

export function Demo() {
  const views = useToolCalls([view])
  return (
    <main className="flex flex-col gap-4 p-6">
      <ToolGroupCard views={views}>
        {views.map((item) => (
          <ToolCallCard key={item.callId} view={item} />
        ))}
      </ToolGroupCard>
      <ToolCallCard view={view} />
    </main>
  )
}
