'use client'

import type { ReactNode } from 'react'
import { ChevronRightIcon } from 'lucide-react'

import { cloudNoteOf } from '@dltech/atlas-client/transcript'
import { cloudCardFormatter, ToolCallLine, ToolDiff } from '@dltech/atlas-tool-cards'
import { ToolCall, useToolCall } from '@dltech/atlas-tool-view/react'
import { DiffViewer } from '@dltech/atlas-ui/ai/diff-viewer'
import { CodeBlock, CodeBlockContent, CodeBlockLine } from '@dltech/atlas-ui/components/code-block'
import { Trace, TraceIcon } from '@dltech/atlas-ui/components/trace'
import { useHighlightedCode } from '@dltech/atlas-ui/hooks/use-highlighted-code'
import { languageOfPath } from '@dltech/atlas-ui/lib/language-of-path'

import { EEditBody, type EditBody, type ToolCallItem } from '../data/transcript-items'
import { viewOfItem } from '../data/transcript-tools'

export type EditCallItem = ToolCallItem & { path: string }

const FOCUS_RING = 'rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

const TOGGLE = `group/trace flex min-w-0 cursor-pointer items-center text-left text-muted-foreground transition-colors hover:text-foreground ${FOCUS_RING}`

function DictatedContent({
  body,
  path,
}: {
  body: Extract<EditBody, { kind: EEditBody.Content }>
  path: string
}) {
  const lines = useHighlightedCode(body.text, languageOfPath(path) ?? '')
  return (
    <CodeBlock size="sm">
      <CodeBlockContent lineNumbers startLine={body.firstLine} className="max-h-64">
        {lines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}

function EditBodyView({ call }: { call: EditCallItem }) {
  const { open } = useToolCall()
  const view = call.view ?? viewOfItem(call)
  if (!open || call.change === undefined) return null
  if (call.change.kind === EEditBody.Content) {
    return <DictatedContent body={call.change} path={call.path} />
  }
  if (view.detail.diff !== undefined) return <ToolDiff view={view} label={call.label} />
  return (
    <DiffViewer
      path={call.label}
      lines={call.change.lines}
      added={call.change.added}
      removed={call.change.removed}
    />
  )
}

const editNoteOf = (call: EditCallItem): ReactNode => {
  const note = call.view === undefined ? '' : cloudNoteOf(call.view.measure)
  if (note === '') return call.elapsed
  return (
    <span className="inline-flex gap-2">
      <span>{note}</span>
      {call.elapsed === undefined ? null : <span>{call.elapsed}</span>}
    </span>
  )
}

function EditLine({ call, icon }: { call: EditCallItem; icon: ReactNode }) {
  return (
    <ToolCallLine
      view={call.view ?? viewOfItem(call)}
      formatter={cloudCardFormatter}
      icon={icon}
      description={editNoteOf(call)}
    />
  )
}

function ToggleIcon() {
  return (
    <TraceIcon className="transition-transform group-aria-expanded/trace:rotate-90">
      <ChevronRightIcon />
    </TraceIcon>
  )
}

function OpenChangesButton({
  call,
  icon,
  onOpenChanges,
}: {
  call: EditCallItem
  icon: ReactNode
  onOpenChanges: (path: string) => void
}) {
  const handleOpen = () => onOpenChanges(call.path)
  return (
    <button
      type="button"
      aria-label={`Open ${call.label} in Changes`}
      onClick={handleOpen}
      className={`w-fit max-w-full min-w-0 text-left ${FOCUS_RING}`}
    >
      <EditLine call={call} icon={icon} />
    </button>
  )
}

function EditHead({
  call,
  icon,
  onOpenChanges,
}: {
  call: EditCallItem
  icon: ReactNode
  onOpenChanges: ((path: string) => void) | null
}) {
  if (onOpenChanges === null) {
    return (
      <ToolCall.Trigger className={`${TOGGLE} w-fit max-w-full gap-1`}>
        <EditLine call={call} icon={icon} />
        <ToggleIcon />
      </ToolCall.Trigger>
    )
  }
  return (
    <div className="flex w-fit max-w-full min-w-0 items-center gap-1">
      <OpenChangesButton call={call} icon={icon} onOpenChanges={onOpenChanges} />
      {call.change === undefined ? null : (
        <ToolCall.Trigger
          aria-label={`Show the edit to ${call.label}`}
          className={`${TOGGLE} -my-0.5 size-6 shrink-0 justify-center hover:bg-muted`}
        >
          <ToggleIcon />
        </ToolCall.Trigger>
      )}
    </div>
  )
}

export function EditToolRow({
  call,
  icon,
  onOpenChanges,
}: {
  call: EditCallItem
  icon: ReactNode
  onOpenChanges: ((path: string) => void) | null
}) {
  return (
    <Trace>
      <div
        data-slot="tool-line"
        className="min-w-0 rounded-lg px-2 py-1.5 transition-colors hover:bg-foreground/[0.04]"
      >
        <ToolCall.Root view={call.view ?? viewOfItem(call)} formatter={cloudCardFormatter}>
          <EditHead call={call} icon={icon} onOpenChanges={onOpenChanges} />
          {call.change === undefined ? null : (
            <ToolCall.Content className="mt-2">
              <EditBodyView call={call} />
            </ToolCall.Content>
          )}
        </ToolCall.Root>
      </div>
    </Trace>
  )
}
