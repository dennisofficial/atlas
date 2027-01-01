import { backlogAnswerLineOf } from '@dltech/atlas-client/backlog'
import { type BacklogDecision, EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemView } from '@dltech/atlas-protocol'
import { EFontWeight, ETextRole, ETextTone, Markdown, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { copyCode } from '../../clipboard/copy-code'
import { Section } from '../../settings/settings-parts'

const MarkdownSection = ({ title, value }: { title: string; value: string }) => (
  <Section title={title}>
    <View style={styles.box}>
      <Markdown value={value} selectable compact onCopyCode={copyCode} />
    </View>
  </Section>
)

const LastDecision = ({ decision }: { decision: BacklogDecision }) => {
  const answer = backlogAnswerLineOf(decision)
  return (
    <Section title="Last decision">
      <View style={styles.box}>
        <Text size={ETextRole.Sm} selectable>
          {decision.question}
        </Text>
        <Text size={ETextRole.Sm} weight={EFontWeight.Semibold} selectable>
          {answer ?? 'Not answered'}
        </Text>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {decision.why}
        </Text>
      </View>
    </Section>
  )
}

export const ItemTextSections = ({ item }: { item: BacklogItemView }) => (
  <>
    {item.problem.trim() === '' ? null : (
      <MarkdownSection title="What is wrong" value={item.problem} />
    )}
    {item.evidence.trim() === '' ? null : (
      <MarkdownSection title="Evidence" value={item.evidence} />
    )}
    {item.decision === null || item.state === EBacklogState.NeedsDecision ? null : (
      <LastDecision decision={item.decision} />
    )}
  </>
)

const styles = StyleSheet.create({
  box: {
    gap: space(2),
    paddingHorizontal: space(4),
    paddingVertical: space(3),
  },
})
