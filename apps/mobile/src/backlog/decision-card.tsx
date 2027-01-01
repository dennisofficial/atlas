import {
  type BacklogAnswerChoice,
  backlogAnswerOf,
  sessionToOpenOf,
} from '@dltech/atlas-client/backlog'
import { BACKLOG_NOTE_MAX } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import {
  Button,
  Card,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Input,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ChevronRight } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { answerDraftOf, keepAnswerDraft } from './answer-drafts'
import { decisionKeyOf } from './backlog-answer'
import { DecisionOptions } from './decision-options'

export const SEND_ANSWER_LABEL = 'Send answer'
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
  const { decision } = item
  if (decision === null) return null
  const sessionId = sessionToOpenOf(item)
  const ready = backlogAnswerOf({ decision, choice }) !== undefined
  const heading = [`#${item.number}`, context, item.routineName]
    .filter((part) => part !== null && part !== undefined)
    .join(' · ')

  const handleChange = (change: Partial<BacklogAnswerChoice>) => {
    const next = { ...choice, ...change }
    keepAnswerDraft({ key, choice: next })
    setChoice(next)
  }
  const handleSelect = (option: string | null) => handleChange({ option })
  const handleText = (text: string) => handleChange({ text })
  const handleSend = () => onAnswer({ item, choice })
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
        <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
          {decision.why}
        </Text>
      </View>
      <DecisionOptions
        options={decision.options}
        recommended={decision.recommended}
        selected={choice.option}
        onSelect={handleSelect}
      />
      <Input
        multiline
        accessibilityLabel="Your answer in your own words"
        placeholder={choice.option === null ? 'Or answer in your own words' : 'Add a note'}
        value={choice.text}
        onChangeText={handleText}
        maxLength={BACKLOG_NOTE_MAX}
        editable={!sending}
      />
      <View style={styles.actions}>
        {onOpenSession === undefined || sessionId === undefined ? null : (
          <Button
            label={ASKING_SESSION_LABEL}
            variant={EButtonVariant.Ghost}
            onPress={() => onOpenSession(sessionId)}
          />
        )}
        <View style={styles.send}>
          <Button
            label={SEND_ANSWER_LABEL}
            disabled={!ready}
            loading={sending}
            onPress={handleSend}
          />
        </View>
      </View>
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
  actions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
  send: {
    flex: 1,
    alignItems: 'flex-end',
  },
})
