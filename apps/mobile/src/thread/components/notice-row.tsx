import {
  Button,
  EButtonSize,
  EButtonVariant,
  EHarnessNoticeTone,
  FilesChangedSummary,
  HarnessNotice,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import * as Clipboard from 'expo-clipboard'
import { StyleSheet, View } from 'react-native'

import { ENoticeTone, type NoticeRow } from '../rows'
import { AgentOpenLink } from './agent-open-link'
import { MessageAttachments } from './message-attachments'

const COPY_REPORT = 'Copy report'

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
}: {
  row: NoticeRow
  threadId: string | undefined
  sessionId: string | undefined
  agentId?: string | undefined
  onOpenAgent?: ((agentId: string) => void) | undefined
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
        working={row.working === true}
      />
      {row.files === undefined ? null : (
        <View style={styles.files}>
          <FilesChangedSummary files={row.files} />
        </View>
      )}
      {row.attachments === undefined ? null : (
        <MessageAttachments
          threadId={threadId}
          sessionId={sessionId}
          attachments={row.attachments}
        />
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

const styles = StyleSheet.create({
  files: {
    alignItems: 'flex-end',
    marginTop: space(1),
  },
})
