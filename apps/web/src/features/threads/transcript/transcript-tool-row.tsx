'use client'

import { memo, type ReactNode } from 'react'
import { BotIcon, BrainIcon, ListChecksIcon, WrenchIcon } from 'lucide-react'

import { cloudCardFormatter, ToolCallCard } from '@dltech/atlas-tool-cards'
import { type ToolDecision, useToolCall } from '@dltech/atlas-tool-view/react'
import { TOOL_KINDS } from '@dltech/atlas-ui/ai/internal/kinds'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import { TranscriptMcpMark } from './mcp-icons'
import { TranscriptCommand } from './transcript-command'
import { EditToolRow, type EditCallItem } from './transcript-edit-row'
import { EToolFamily, type ToolCallItem } from '../data/transcript-items'
import { viewOfItem, type ToolPictureItem } from '../data/transcript-tools'
import { TranscriptToolPicture } from './transcript-tool-picture'

const ICON_OF_FAMILY: Record<EToolFamily, ReactNode> = {
  [EToolFamily.Agent]: <BotIcon />,
  [EToolFamily.Plan]: <ListChecksIcon />,
  [EToolFamily.Memory]: <BrainIcon />,
  [EToolFamily.Other]: <WrenchIcon />,
}

const OPENABLE_STATES: readonly EToolState[] = [EToolState.Running, EToolState.Done]

const isOpenableEdit = (call: ToolCallItem): call is EditCallItem =>
  call.kind === EToolKind.Edit && call.path !== undefined && OPENABLE_STATES.includes(call.state)

const iconOf = (call: ToolCallItem): ReactNode => {
  const Icon = (TOOL_KINDS[call.kind] ?? TOOL_KINDS[EToolKind.Shell]).icon
  if (call.mcp !== undefined) return <TranscriptMcpMark server={call.mcp.key} />
  if (call.family !== undefined) return ICON_OF_FAMILY[call.family]
  return Icon === undefined ? undefined : <Icon />
}

const descriptionOf = (call: ToolCallItem): string | undefined =>
  call.mcp !== undefined && call.view?.waiting === true && !call.view.serverTask
    ? 'Waiting'
    : call.elapsed

const titleOf = (call: ToolCallItem): ReactNode | undefined => {
  if (call.mcp === undefined) return undefined
  return (
    <span title={`${call.mcp.server} ${call.mcp.tool}`}>
      <span className={call.state === EToolState.Error ? 'text-destructive' : 'text-foreground'}>
        {call.mcp.server}
      </span>{' '}
      <span>{call.mcp.tool}</span>
    </span>
  )
}

function OpenedPicture({ image }: { image: ToolPictureItem }) {
  const { open } = useToolCall()
  return open ? <TranscriptToolPicture {...image} /> : null
}

export const ToolRow = memo(function ToolRow({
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
  const { image, command } = call
  const showOutput =
    image !== undefined ||
    command !== undefined ||
    (outputText !== undefined && outputText.length > 0)
  const body =
    command !== undefined ? (
      <TranscriptCommand callId={call.id} command={command} />
    ) : image !== undefined ? (
      <OpenedPicture image={image} />
    ) : undefined

  if (isOpenableEdit(call) && (onOpenChanges !== null || call.change !== undefined)) {
    return <EditToolRow call={call} icon={iconOf(call)} onOpenChanges={onOpenChanges} />
  }

  const card = (
    <ToolCallCard
      view={view}
      formatter={cloudCardFormatter}
      onDecision={onDecision}
      icon={iconOf(call)}
      description={descriptionOf(call)}
      showOutput={showOutput}
      {...(title === undefined ? {} : { title })}
      {...(body === undefined ? {} : { body })}
      {...(outputText === undefined ? {} : { outputText })}
    />
  )
  if (call.mcp === undefined) return card
  return (
    <div
      data-server-task={view.serverTask}
      className="contents data-server-task:[&_[data-slot=trace-description]]:flex-none"
    >
      {card}
    </div>
  )
})
