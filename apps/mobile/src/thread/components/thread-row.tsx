import { RunCollapse, WorkedDivider } from '@dltech/atlas-ui-native'
import { memo } from 'react'

import type { MessageActionHandlers, QueuedMessageActions } from '../message-actions'
import { ERowKind, type SessionNameOf, type ThreadRow } from '../rows'
import { isStoppedRow, type RowResume } from '../stopped-line'
import type { AgentLinks } from '../session/agent-links'
import { ImagesRowView } from './images-row'
import { BrowserRowView } from './browser-row'
import { MessageRowView } from './message-row'
import { NoticeRowView } from './notice-row'
import { RotationRowView } from './rotation-row'
import { SignInRowView } from './sign-in-row'
import { SpawnGroupView } from './spawn-group'
import { SpawnRowView } from './spawn-row'
import { StoppedLineView } from './stopped-line-row'
import { WorkRowView } from './work-row'

const ThreadRowContent = ({
  row,
  threadId,
  sessionId,
  sessionNameOf,
  agentLinks,
  onOpenAgent,
  queuedLabel,
  queuedActions,
  messageActions,
  resume,
  workHint,
  onRetryWake,
  onToggleFold,
  onToggleGroup,
}: {
  row: ThreadRow
  threadId: string | undefined
  sessionId: string | undefined
  sessionNameOf?: SessionNameOf | undefined
  agentLinks?: AgentLinks | undefined
  onOpenAgent?: ((agentId: string) => void) | undefined
  queuedLabel?: string | undefined
  queuedActions?: QueuedMessageActions | undefined
  messageActions?: MessageActionHandlers | undefined
  resume?: RowResume | undefined
  workHint?: string | undefined
  onRetryWake?: (() => void) | undefined
  onToggleFold?: ((id: string) => void) | undefined
  onToggleGroup?: ((args: { key: string; open: boolean }) => void) | undefined
}) => (
  <>
    {row.kind === ERowKind.Message ? (
      <MessageRowView
        row={row}
        threadId={threadId}
        sessionId={sessionId}
        sessionNameOf={sessionNameOf}
        queuedLabel={queuedLabel}
        queuedActions={queuedActions}
        messageActions={messageActions}
      />
    ) : null}
    {row.kind === ERowKind.Work ? (
      <WorkRowView row={row} onOpenAgent={onOpenAgent} hint={workHint} />
    ) : null}
    {row.kind === ERowKind.Browser ? <BrowserRowView row={row} /> : null}
    {row.kind === ERowKind.Spawn ? <SpawnRowView row={row} onOpenAgent={onOpenAgent} /> : null}
    {row.kind === ERowKind.SpawnGroup ? (
      <SpawnGroupView
        group={row}
        onOpenAgent={onOpenAgent}
        onToggle={() => onToggleGroup?.({ key: row.id, open: row.open })}
      />
    ) : null}
    {isStoppedRow(row) ? (
      <StoppedLineView
        pending={resume?.pending === true}
        onResume={resume?.rowId === row.id ? resume.onResume : undefined}
      />
    ) : null}
    {row.kind === ERowKind.Fold ? (
      <WorkedDivider
        label={row.label}
        files={row.files}
        open={row.open}
        onToggle={() => onToggleFold?.(row.id)}
      />
    ) : null}
    {row.kind === ERowKind.FoldCollapse ? (
      <RunCollapse onCollapse={() => onToggleFold?.(row.foldId)} />
    ) : null}
    {row.kind === ERowKind.Images ? <ImagesRowView row={row} sessionId={sessionId} /> : null}
    {row.kind === ERowKind.SignIn ? <SignInRowView row={row} /> : null}
    {row.kind === ERowKind.Rotation ? <RotationRowView row={row} /> : null}
    {row.kind === ERowKind.Notice ? (
      <NoticeRowView
        row={row}
        threadId={threadId}
        sessionId={sessionId}
        agentId={agentLinks?.byEventId.get(row.id)}
        onOpenAgent={onOpenAgent}
        onRetryWake={onRetryWake}
      />
    ) : null}
  </>
)

export const ThreadRowView = memo(ThreadRowContent)
