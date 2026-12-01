import {
  Button,
  EButtonSize,
  EButtonVariant,
  EFontFamily,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { CircleAlert } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { GlassSurface } from '../../navigation/glass-surface'
import type { RunFailureCardAction, RunFailureCardModel } from '../session/run-failure-card-model'

const ActionButton = ({ action }: { action: RunFailureCardAction }) => (
  <Button
    label={action.label}
    size={EButtonSize.Sm}
    variant={action.primary ? EButtonVariant.Default : EButtonVariant.Outline}
    loading={action.pending}
    disabled={action.disabled || action.pending}
    onPress={action.onPress}
  />
)

export const RunFailureCard = ({ card }: { card: RunFailureCardModel }) => {
  const theme = useTheme()
  return (
    <View style={styles.wrap}>
      <GlassSurface style={styles.card}>
        <View accessibilityRole="alert" accessibilityLabel="Run failure" style={styles.row}>
          <Icon icon={CircleAlert} size={16} color={theme.mutedForeground} />
          <View style={styles.body}>
            <Text size={ETextRole.Sm} weight={EFontWeight.Medium}>
              {card.title}
            </Text>
            <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
              {card.detail}
            </Text>
            {card.meta === undefined ? null : (
              <Text size={ETextRole.Xs} tone={ETextTone.Muted} family={EFontFamily.Mono}>
                {card.meta}
              </Text>
            )}
            {card.notes.map((note) => (
              <Text key={note} size={ETextRole.Xs} tone={ETextTone.Muted}>
                {note}
              </Text>
            ))}
          </View>
        </View>
        {card.actions.length === 0 ? null : (
          <View style={styles.actions}>
            {card.actions.map((action) => (
              <ActionButton key={action.id} action={action} />
            ))}
          </View>
        )}
      </GlassSurface>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    paddingBottom: space(2),
    paddingHorizontal: space(3),
  },
  card: {
    borderRadius: radius(1.4),
    gap: space(2),
    padding: space(3),
  },
  row: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: space(2),
  },
  body: {
    flex: 1,
    gap: space(0.5),
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(1.5),
  },
})
