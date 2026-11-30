import {
  Button,
  EButtonSize,
  EButtonVariant,
  EHarnessNoticeTone,
  HarnessNotice,
} from '@dltech/atlas-ui-native'
import * as Clipboard from 'expo-clipboard'

import { ENoticeTone, type NoticeRow } from '../rows'
import { AgentOpenLink } from './agent-open-link'

const COPY_REPORT = 'Copy report'

const toneOf = (tone: ENoticeTone): EHarnessNoticeTone => {
  if (tone === ENoticeTone.Attention) return EHarnessNoticeTone.Attention
  if (tone === ENoticeTone.Failed) return EHarnessNoticeTone.Failed
  if (tone === ENoticeTone.Ok) return EHarnessNoticeTone.Ok
  return EHarnessNoticeTone.Quiet
}

export const NoticeRowView = ({
  row,
  agentId,
  onOpenAgent,
}: {
  row: NoticeRow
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
