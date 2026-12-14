import {
  Button,
  EButtonSize,
  EButtonVariant,
  EHarnessNoticeTone,
  FilesChangedSummary,
  HarnessNotice,
  Text,
  ETextRole,
  ETextTone,
} from '@dltech/atlas-ui-native'
import * as Clipboard from 'expo-clipboard'

import { useClockNow } from '../clock'
import { noticeFieldsOf } from '../notice-fields'
import { REPLACE_POD_LABEL } from '../replace-pod/replace-pod-copy'
import { useReplacePod } from '../replace-pod/use-replace-pod'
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

  const { copyText, wakeWaiting } = row
  const now = useClockNow(wakeWaiting !== undefined)
  const waiting =
    wakeWaiting === undefined
      ? null
      : noticeFieldsOf({
          entry: wakeWaiting.entry,
          now,
          pod: wakeWaiting.pod,
          latest: wakeWaiting.latest,
        })
  const title = waiting?.title ?? row.title
  const body = waiting?.body ?? row.body
  const working = waiting === null ? row.working === true : waiting.working === true
  const retry = waiting === null ? row.retry : waiting.retry
  const replacePod = waiting === null ? row.replacePod : waiting.replacePod
  const replace = useReplacePod(sessionId)
  const handleCopy = () => {
    if (copyText === undefined) return
    void Clipboard.setStringAsync(copyText)
  }

  return (
    <>
      <HarnessNotice
        title={title}
        tone={toneOf(waiting?.tone ?? row.tone)}
        body={body}
        meta={row.files === undefined ? undefined : <FilesChangedSummary files={row.files} />}
        working={working}
      />
      {row.attachments === undefined ? null : (
        <MessageAttachments
          threadId={threadId}
          sessionId={sessionId}
          attachments={row.attachments}
        />
      )}
      {retry === true && onRetryWake !== undefined ? (
        <Button
          label={RETRY}
          onPress={onRetryWake}
          variant={EButtonVariant.Outline}
          size={EButtonSize.Sm}
        />
      ) : null}
      {replacePod === true && sessionId !== undefined ? (
        <Button
          label={REPLACE_POD_LABEL}
          onPress={replace.handleReplace}
          variant={EButtonVariant.Outline}
          size={EButtonSize.Sm}
        />
      ) : null}
      {replace.error === undefined ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
          {replace.error}
        </Text>
      )}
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
