import {
  Button,
  EButtonSize,
  EButtonVariant,
  EHarnessNoticeTone,
  FilesChangedSummary,
  HarnessNotice,
} from '@dltech/atlas-ui-native'
import * as Clipboard from 'expo-clipboard'

import { ENoticeTone, type NoticeRow } from '../rows'
import { AgentOpenLink } from './agent-open-link'
import { MessageAttachments } from './message-attachments'

const COPY_REPORT = 'Copy report'

const RETRY = 'Retry'

const toneOf = (tone: ENoticeTone): EHarnessNoticeTone => {
  if (tone === ENoticeTone.Attention) return EHarnessNoticeTone.Attention
  if (tone === ENoticeTone.Failed) return EHarnessNoticeTone.Failed
  if (tone === ENoticeTone.Ok) return EHarnessNoticeTone.Ok
  return EHarnessNoticeTone.Quiet
}

export const NoticeRowView = ({
  row,
  threadId,
  sessionId,
  agentId,
  onOpenAgent,
  onRetryWake,
}: {
  row: NoticeRow
  threadId: string | undefined
  sessionId: string | undefined
  agentId?: string | undefined
  onOpenAgent?: ((agentId: string) => void) | undefined
  onRetryWake?: (() => void) | undefined
}) => {
  const handleOpenAgent = () => {
    if (agentId === undefined || onOpenAgent === undefined) return
    onOpenAgent(agentId)
  }

  const { copyText } = row
  const handleCopy = () => {
    if (copyText === undefined) return
    void Clipboard.setStringAsync(copyText)
  }

  return (
    <>
      <HarnessNotice
        title={row.title}
        tone={toneOf(row.tone)}
        body={row.body}
        meta={row.files === undefined ? undefined : <FilesChangedSummary files={row.files} />}
        working={row.working === true}
      />
      {row.attachments === undefined ? null : (
        <MessageAttachments
          threadId={threadId}
          sessionId={sessionId}
          attachments={row.attachments}
        />
      )}
      {row.retry === true && onRetryWake !== undefined ? (
        <Button
          label={RETRY}
          onPress={onRetryWake}
          variant={EButtonVariant.Outline}
          size={EButtonSize.Sm}
        />
      ) : null}
      {copyText === undefined ? null : (
        <Button
          label={COPY_REPORT}
          onPress={handleCopy}
          variant={EButtonVariant.Outline}
          size={EButtonSize.Sm}
        />
      )}
      {agentId === undefined || onOpenAgent === undefined ? null : (
        <AgentOpenLink onPress={handleOpenAgent} />
      )}
    </>
  )
}
