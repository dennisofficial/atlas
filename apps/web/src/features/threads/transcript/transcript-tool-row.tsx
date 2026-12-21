'use client'

import type { ReactNode } from 'react'
import { BotIcon, BrainIcon, ChevronRightIcon, ListChecksIcon, WrenchIcon } from 'lucide-react'

import { ToolCall, type ToolDecision } from '@dltech/atlas-tool-view/react'
import { StepLine } from '@dltech/atlas-ui/ai/internal/step'
import { TOOL_KINDS } from '@dltech/atlas-ui/ai/internal/kinds'
import { Confirmation, EConfirmationState } from '@dltech/atlas-ui/ai/confirmation'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'
import { DiffViewer } from '@dltech/atlas-ui/ai/diff-viewer'
import { CodeBlock, CodeBlockContent, CodeBlockLine } from '@dltech/atlas-ui/components/code-block'
import { Trace, TraceIcon } from '@dltech/atlas-ui/components/trace'
import { useHighlightedCode } from '@dltech/atlas-ui/hooks/use-highlighted-code'
import { languageOfPath } from '@dltech/atlas-ui/lib/language-of-path'

import { TranscriptMcpMark } from './mcp-icons'
import { EEditBody, EToolFamily, type EditBody, type ToolCallItem } from '../data/transcript-items'
import { viewOfItem } from '../data/transcript-tools'

const ICON_OF_FAMILY: Record<EToolFamily, ReactNode> = {
  [EToolFamily.Agent]: <BotIcon />,
  [EToolFamily.Plan]: <ListChecksIcon />,
  [EToolFamily.Memory]: <BrainIcon />,
  [EToolFamily.Other]: <WrenchIcon />,
}

const OPENABLE_STATES: readonly EToolState[] = [EToolState.Running, EToolState.Done]

const isOpenableEdit = (call: ToolCallItem): call is ToolCallItem & { path: string } =>
  call.kind === EToolKind.Edit && call.path !== undefined && OPENABLE_STATES.includes(call.state)

const TRIGGER =
  'group/trace flex w-fit max-w-full min-w-0 cursor-pointer items-center gap-1 rounded-md text-left text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 has-[[data-status=error]]:text-destructive'

const CONTENT =
  'mt-2 mb-1 ml-[calc(--spacing(2)-1px)] min-h-0 min-w-0 overflow-hidden border-l pr-1 pl-4 leading-relaxed wrap-break-word text-muted-foreground'

const CONTENT_PANEL =
  'grid grid-rows-[1fr] overflow-hidden transition-[grid-template-rows] duration-200 starting:grid-rows-[0fr] motion-reduce:transition-none'

const appearanceOf = (call: ToolCallItem) => TOOL_KINDS[call.kind] ?? TOOL_KINDS[EToolKind.Shell]

const iconOf = (call: ToolCallItem): ReactNode => {
  const Icon = appearanceOf(call).icon
  if (call.mcp !== undefined) return <TranscriptMcpMark server={call.mcp.key} />
  if (call.family !== undefined) return ICON_OF_FAMILY[call.family]
  return Icon === undefined ? undefined : <Icon />
}

const statusOf = (call: ToolCallItem): 'running' | 'error' | undefined => {
  if (call.state === EToolState.Running) return 'running'
  if (call.state === EToolState.Error) return 'error'
  return undefined
}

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

function EditBodyView({ body, label, path }: { body: EditBody; label: string; path: string }) {
  if (body.kind === EEditBody.Diff) {
    return <DiffViewer path={label} lines={body.lines} added={body.added} removed={body.removed} />
  }
  return <DictatedContent body={body} path={path} />
}

function EditLine({
  call,
  onOpenChanges,
}: {
  call: ToolCallItem & { path: string }
  onOpenChanges: ((path: string) => void) | null
}) {
  const line = (
    <ToolCall.Root view={call.view ?? viewOfItem(call)}>
      <StepLine
        icon={iconOf(call)}
        title={<ToolCall.Title>{titleOf(call)}</ToolCall.Title>}
        description={call.elapsed}
        status={statusOf(call)}
      />
    </ToolCall.Root>
  )
  if (onOpenChanges === null) return line
  const handleOpen = () => onOpenChanges(call.path)
  return (
    <button
      type="button"
      aria-label={`Open ${call.label} in Changes`}
      onClick={handleOpen}
      className="w-fit max-w-full rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {line}
    </button>
  )
}

function EditToolRow({
  call,
  onOpenChanges,
}: {
  call: ToolCallItem & { path: string }
  onOpenChanges: ((path: string) => void) | null
}) {
  return (
    <Trace>
      <EditLine call={call} onOpenChanges={onOpenChanges} />
      {call.change === undefined ? null : (
        <EditBodyView body={call.change} label={call.label} path={call.path} />
      )}
    </Trace>
  )
}

function titleOf(call: ToolCallItem): ReactNode {
  if (call.mcp !== undefined) {
    return (
      <>
        <span className={call.state === EToolState.Error ? 'text-destructive' : 'text-foreground'}>
          {call.mcp.server}
        </span>{' '}
        <span>{call.mcp.tool}</span>
      </>
    )
  }
  return call.title ?? toolTitleOf(call)
}

const toolTitleOf = (call: ToolCallItem): string => {
  const appearance = appearanceOf(call)
  if (call.state === EToolState.Running) return `${appearance.running} ${call.label}`
  if (call.state === EToolState.Error) return `${appearance.error} ${call.label}`
  if (call.state === EToolState.Denied) return `Denied ${call.label}`
  if (call.state === EToolState.AwaitingApproval) return `${appearance.ask} ${call.label}?`
  return `${appearance.done} ${call.label}`
}

function ApprovalRow({ call }: { call: ToolCallItem }) {
  const view = call.view ?? viewOfItem(call)
  const Icon = appearanceOf(call).icon
  const icon = iconOf(call) ?? (Icon === undefined ? undefined : <Icon />)
  return (
    <ToolCall.Root view={view}>
      <ToolCall.Approval asChild>
        <Confirmation
          icon={icon}
          title={<ToolCall.Title>{titleOf(call)}</ToolCall.Title>}
          state={EConfirmationState.Pending}
        />
      </ToolCall.Approval>
    </ToolCall.Root>
  )
}

function CallRow({
  call,
  onOpenChanges,
  onDecision,
}: {
  call: ToolCallItem
  onOpenChanges: ((path: string) => void) | null
  onDecision?: ((decision: ToolDecision) => void) | undefined
}) {
  if (call.state === EToolState.AwaitingApproval) return <ApprovalRow call={call} />
  if (isOpenableEdit(call) && (onOpenChanges !== null || call.change !== undefined)) {
    return <EditToolRow call={call} onOpenChanges={onOpenChanges} />
  }

  const view = call.view ?? viewOfItem(call)
  const failed = call.state === EToolState.Error
  const text = failed ? call.errorText : call.output
  const body =
    text !== undefined && text.length > 0 && call.state !== EToolState.Running ? (
      <CodeBlock size="sm">
        <CodeBlockContent wrap className="max-h-64">
          {text}
        </CodeBlockContent>
      </CodeBlock>
    ) : undefined

  return (
    <Trace>
      <div
        data-slot="tool-line"
        className="min-w-0 rounded-lg px-2 py-1.5 transition-colors hover:bg-foreground/[0.04]"
      >
        <ToolCall.Root view={view} defaultOpen={failed} onDecision={onDecision}>
          {body === undefined ? (
            <StepLine
              icon={iconOf(call)}
              title={<ToolCall.Title>{titleOf(call)}</ToolCall.Title>}
              description={call.elapsed}
              status={statusOf(call)}
            />
          ) : (
            <>
              <ToolCall.Trigger className={TRIGGER}>
                <StepLine
                  icon={iconOf(call)}
                  title={<ToolCall.Title>{titleOf(call)}</ToolCall.Title>}
                  description={call.elapsed}
                  status={statusOf(call)}
                />
                <TraceIcon className="transition-transform group-aria-expanded/trace:rotate-90">
                  <ChevronRightIcon />
                </TraceIcon>
              </ToolCall.Trigger>
              <ToolCall.Content className={CONTENT_PANEL}>
                <div data-slot="trace-collapsible-content-inner" className={CONTENT}>
                  {body}
                </div>
              </ToolCall.Content>
            </>
          )}
        </ToolCall.Root>
      </div>
    </Trace>
  )
}

export function ToolRow({
  call,
  onOpenChanges,
  onDecision,
}: {
  call: ToolCallItem
  onOpenChanges: ((path: string) => void) | null
  onDecision?: ((decision: ToolDecision) => void) | undefined
}) {
  return <CallRow call={call} onOpenChanges={onOpenChanges} onDecision={onDecision} />
}
