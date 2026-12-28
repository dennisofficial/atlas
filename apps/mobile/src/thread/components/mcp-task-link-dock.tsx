import {
  mcpTaskLinkCardKeyOf,
  mcpTaskLinkCardsOf,
  type McpTaskLinkApi,
  type McpTaskLinkCard,
} from '@dltech/atlas-client/session'
import type { SessionMcpTask } from '@dltech/atlas-protocol'
import { radius, space } from '@dltech/atlas-ui/tokens'
import {
  EFontFamily,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
  withAlpha,
} from '@dltech/atlas-ui-native'
import { ChevronDown, ExternalLink } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  type TextLayoutEvent,
  useWindowDimensions,
  View,
} from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { useKeyboard } from '../../layout/use-keyboard'
import { useMcpTaskLink } from '../session/use-mcp-task-link'

const PREVIEW_LINES = 3

const ServerMessage = ({ card }: { card: McpTaskLinkCard }) => {
  const theme = useTheme()
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const clamped = overflows && !expanded
  const handleToggle = () => setExpanded((value) => !value)
  const handleTextLayout = ({ nativeEvent }: TextLayoutEvent) => {
    if (!clamped) setOverflows(nativeEvent.lines.length > PREVIEW_LINES)
  }
  return (
    <View style={styles.row}>
      <Text
        style={styles.body}
        selectable={false}
        numberOfLines={clamped ? PREVIEW_LINES : undefined}
        onTextLayout={handleTextLayout}
      >
        {card.message}
      </Text>
      {overflows ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${expanded ? 'Show less' : 'Show more'}, ${card.server}`}
          accessibilityState={{ expanded }}
          onPress={handleToggle}
          style={({ pressed }) => [styles.toggle, { opacity: pressed ? 0.6 : 1 }]}
        >
          <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
            <Icon icon={ChevronDown} size={16} color={theme.foreground} />
          </View>
        </Pressable>
      ) : null}
    </View>
  )
}

const Action = ({
  label,
  server,
  primary,
  busy,
  onPress,
}: {
  label: string
  server: string
  primary?: boolean
  busy: boolean
  onPress: () => void
}) => {
  const theme = useTheme()
  const backgroundColor = primary ? (busy ? theme.muted : theme.primary) : 'transparent'
  const color = busy ? theme.mutedForeground : primary ? theme.primaryForeground : theme.foreground
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${server}`}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.action, { backgroundColor, opacity: pressed ? 0.8 : 1 }]}
    >
      <Text weight={EFontWeight.Medium} color={color}>
        {label}
      </Text>
    </Pressable>
  )
}

const LinkCard = (props: { card: McpTaskLinkCard; api: McpTaskLinkApi; sessionId: string }) => {
  const { card } = props
  const theme = useTheme()
  const view = useMcpTaskLink(props)
  const detail = withAlpha({ color: theme.foreground, alpha: 0.75 })
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.card,
          borderColor: withAlpha({ color: theme.primary, alpha: 0.3 }),
        },
      ]}
    >
      <View style={styles.row}>
        <Icon icon={ExternalLink} size={16} color={theme.primary} />
        <View style={styles.body}>
          <Text accessibilityRole="header" weight={EFontWeight.Semibold}>
            {view.title}
          </Text>
          <Text size={ETextRole.Xs} family={EFontFamily.Mono} color={detail}>
            {card.tool}
          </Text>
        </View>
      </View>
      {card.message ? <ServerMessage card={card} /> : null}
      <View
        style={[
          styles.destination,
          { backgroundColor: withAlpha({ color: theme.primary, alpha: 0.1 }) },
        ]}
      >
        <Text weight={EFontWeight.Semibold}>{card.host}</Text>
        <Text selectable size={ETextRole.Xs} family={EFontFamily.Mono}>
          {card.url}
        </Text>
      </View>
      <Text size={ETextRole.Xs} color={detail}>
        {view.note}
      </Text>
      {view.error === undefined ? null : (
        <Text accessibilityRole="alert" size={ETextRole.Xs} tone={ETextTone.Destructive}>
          {view.error}
        </Text>
      )}
      <View style={styles.actions}>
        <Action
          label={view.declineLabel}
          server={card.server}
          busy={view.busy}
          onPress={view.handleDecline}
        />
        <Action
          primary
          label={view.openLabel}
          server={card.server}
          busy={view.busy}
          onPress={view.handleOpen}
        />
      </View>
    </View>
  )
}

export const McpTaskLinkDock = ({
  sessionId,
  tasks,
}: {
  sessionId: string
  tasks: readonly SessionMcpTask[] | undefined
}) => {
  const { api } = useAuth()
  const { height } = useWindowDimensions()
  const { inset } = useKeyboard()
  const cards = useMemo(() => mcpTaskLinkCardsOf(tasks), [tasks])
  if (cards.length === 0 || api === undefined) return null
  const answers: McpTaskLinkApi = {
    answerMcpTask: (input) => api.sessions.answerMcpTask.mutate(input),
  }
  return (
    <ScrollView
      scrollsToTop={false}
      keyboardShouldPersistTaps="handled"
      style={{ maxHeight: (height - inset) / 2 }}
      contentContainerStyle={styles.dock}
    >
      {cards.map((card) => (
        <LinkCard
          key={mcpTaskLinkCardKeyOf(card)}
          card={card}
          sessionId={sessionId}
          api={answers}
        />
      ))}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  dock: {
    gap: space(2),
    paddingBottom: space(2),
    paddingHorizontal: space(3),
  },
  card: {
    borderRadius: radius(1.4),
    borderWidth: 1,
    gap: space(2),
    paddingHorizontal: space(3),
    paddingVertical: space(2),
  },
  row: {
    flexDirection: 'row',
    gap: space(2),
  },
  body: {
    flex: 1,
    gap: space(0.5),
  },
  destination: {
    gap: space(0.5),
    borderRadius: radius(0.8),
    marginHorizontal: -space(1.5),
    padding: space(1.5),
  },
  toggle: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    width: 44,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: space(2),
  },
  action: {
    alignItems: 'center',
    borderRadius: radius(1),
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: space(4),
  },
})
