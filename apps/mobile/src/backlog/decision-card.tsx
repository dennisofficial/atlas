import {
  type BacklogAnswerChoice,
  backlogAnswerOf,
  sessionToOpenOf,
} from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import {
  Button,
  Card,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ChevronRight } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { answerDraftOf, keepAnswerDraft } from './answer-drafts'
import { decisionKeyOf } from './backlog-answer'
import { DecisionButtons } from './decision-buttons'
import { OwnWords } from './decision-own-words'

export { SEND_ANSWER_LABEL } from './decision-own-words'
export { OTHER_ANSWER_LABEL } from './decision-buttons'
export const ASKING_SESSION_LABEL = 'Open session'

export const DecisionCard = ({
  item,
  context,
  sending,
  onAnswer,
  onOpenItem,
  onOpenSession,
  flat = false,
}: {
  item: BacklogItemSummary
  context?: string | undefined
  sending: boolean
  onAnswer: (args: { item: BacklogItemSummary; choice: BacklogAnswerChoice }) => void
  onOpenItem?: (() => void) | undefined
  onOpenSession?: ((sessionId: string) => void) | undefined
  flat?: boolean
}) => {
  const theme = useTheme()
  const key = decisionKeyOf(item)
  const [choice, setChoice] = useState(() => answerDraftOf(key))
  const [writing, setWriting] = useState(() => answerDraftOf(key).text !== '')
  const { decision } = item
  if (decision === null) return null
  const sessionId = sessionToOpenOf(item)
  const heading = [`#${item.number}`, context, item.routineName]
    .filter((part) => part !== null && part !== undefined)
    .join(' · ')

  const handleChange = (next: BacklogAnswerChoice) => {
    keepAnswerDraft({ key, choice: next })
    setChoice(next)
  }
  const handleAnswer = (next: BacklogAnswerChoice) => {
    handleChange(next)
    onAnswer({ item, choice: next })
  }
  const handlePick = (option: string) => handleAnswer({ option, text: '' })
  const handleSend = () => handleAnswer({ option: null, text: choice.text })
  const handleText = (text: string) => handleChange({ option: null, text })
  const handleWrite = () => setWriting(true)
  const handleCancel = () => {
    handleChange({ option: null, text: '' })
    setWriting(false)
  }
  const Frame = flat ? View : Card

  return (
    <Frame style={flat ? styles.flat : styles.card}>
      {onOpenItem === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open item ${item.number}, ${item.title}`}
          onPress={onOpenItem}
          style={styles.heading}
        >
          <View style={styles.headingCopy}>
            <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
              {heading}
            </Text>
            <Text
              size={ETextRole.Sm}
              tone={ETextTone.Muted}
              weight={EFontWeight.Medium}
              numberOfLines={2}
            >
              {item.title}
            </Text>
          </View>
          <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
        </Pressable>
      )}
      <View style={styles.question}>
        <Text size={ETextRole.Base} weight={EFontWeight.Semibold}>
          {decision.question}
        </Text>
        <Text size={ETextRole.Sm}>{`Recommendation: ${decision.why}`}</Text>
      </View>
      {writing ? (
        <OwnWords
          text={choice.text}
          ready={backlogAnswerOf({ decision, choice: { ...choice, option: null } }) !== undefined}
          sending={sending}
          onChangeText={handleText}
          onCancel={handleCancel}
          onSend={handleSend}
        />
      ) : (
        <DecisionButtons
          decision={decision}
          picked={choice.option}
          sending={sending}
          onPick={handlePick}
          onWrite={handleWrite}
        />
      )}
      {onOpenSession === undefined || sessionId === undefined ? null : (
        <Button
          label={ASKING_SESSION_LABEL}
          variant={EButtonVariant.Ghost}
          onPress={() => onOpenSession(sessionId)}
        />
      )}
    </Frame>
  )
}

const styles = StyleSheet.create({
  card: {
    gap: space(3),
  },
  flat: {
    gap: space(3),
    padding: space(4),
  },
  heading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    justifyContent: 'space-between',
  },
  headingCopy: {
    flexShrink: 1,
    gap: space(0.5),
  },
  question: {
    gap: space(1),
  },
})
