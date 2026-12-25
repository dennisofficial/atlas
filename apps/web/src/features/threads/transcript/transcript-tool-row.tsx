'use client'

import type { ReactNode } from 'react'
import { BotIcon, BrainIcon, ListChecksIcon, WrenchIcon } from 'lucide-react'

import { cloudCardFormatter, ToolCallCard, ToolCallLine, ToolDiff } from '@dltech/atlas-tool-cards'
import type { ToolDecision } from '@dltech/atlas-tool-view/react'
import { CodeBlock, CodeBlockContent, CodeBlockLine } from '@dltech/atlas-ui/components/code-block'
import { DiffViewer } from '@dltech/atlas-ui/ai/diff-viewer'
import { TOOL_KINDS } from '@dltech/atlas-ui/ai/internal/kinds'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'
import { Trace } from '@dltech/atlas-ui/components/trace'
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

const iconOf = (call: ToolCallItem): ReactNode => {
  const Icon = (TOOL_KINDS[call.kind] ?? TOOL_KINDS[EToolKind.Shell]).icon
  if (call.mcp !== undefined) return <TranscriptMcpMark server={call.mcp.key} />
  if (call.family !== undefined) return ICON_OF_FAMILY[call.family]
  return Icon === undefined ? undefined : <Icon />
}

const descriptionOf = (call: ToolCallItem): string | undefined =>
  call.mcp !== undefined && call.view?.waiting === true ? 'Waiting' : call.elapsed

const titleOf = (call: ToolCallItem): ReactNode | undefined => {
  if (call.mcp === undefined) return undefined
  return (
    <>
      <span className={call.state === EToolState.Error ? 'text-destructive' : 'text-foreground'}>
        {call.mcp.server}
      </span>{' '}
      <span>{call.mcp.tool}</span>
    </>
  )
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

function EditBodyView({ call }: { call: ToolCallItem & { path: string } }) {
  const view = call.view ?? viewOfItem(call)
  if (call.change === undefined) return null
  if (call.change.kind === EEditBody.Diff) {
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
  return <DictatedContent body={call.change} path={call.path} />
}

function EditLine({
  call,
  onOpenChanges,
}: {
  call: ToolCallItem & { path: string }
  onOpenChanges: ((path: string) => void) | null
}) {
  const line = (
    <ToolCallLine
      view={call.view ?? viewOfItem(call)}
      formatter={cloudCardFormatter}
      icon={iconOf(call)}
      description={call.elapsed}
    />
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
      {call.change === undefined ? null : <EditBodyView call={call} />}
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
  const view = call.view ?? viewOfItem(call)
  const title = titleOf(call)
  const outputText =
    call.state === EToolState.Error
      ? call.errorText
      : call.state === EToolState.AwaitingApproval
        ? undefined
        : call.output
  const showOutput = outputText !== undefined && outputText.length > 0

  if (isOpenableEdit(call) && (onOpenChanges !== null || call.change !== undefined)) {
    return <EditToolRow call={call} onOpenChanges={onOpenChanges} />
  }

  return (
    <ToolCallCard
      view={view}
      formatter={cloudCardFormatter}
      onDecision={onDecision}
      icon={iconOf(call)}
      description={descriptionOf(call)}
      showOutput={showOutput}
      {...(title === undefined ? {} : { title })}
      {...(outputText === undefined ? {} : { outputText })}
    />
  )
}
