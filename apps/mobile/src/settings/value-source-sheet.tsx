import { type IValueSourceRow, valueSourceSheetOfParam } from '@dltech/atlas-client/settings'
import {
  CardRow,
  EFontFamily,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { Check, ChevronRight } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { mobileHrefOfWebPath } from './mobile-scope-routes'
import { Section } from './settings-parts'
import { SettingsScroll } from './settings-scroll'

const ChainRow = ({ row }: { row: IValueSourceRow }) => {
  const theme = useTheme()
  const href = row.href === null ? null : mobileHrefOfWebPath(row.href)
  const handlePress = () => {
    if (href === null) return
    router.dismiss()
    router.push(href)
  }
  const body = (
    <CardRow>
      <View style={styles.name}>
        <View style={styles.check}>
          {row.isWinner ? <Icon icon={Check} color={theme.foreground} size={16} /> : null}
        </View>
        <Text
          size={ETextRole.Base}
          weight={row.isWinner ? EFontWeight.Medium : EFontWeight.Regular}
          numberOfLines={1}
          style={styles.label}
        >
          {row.name}
        </Text>
      </View>
      <View style={styles.value}>
        <Text
          size={ETextRole.Sm}
          tone={ETextTone.Muted}
          family={EFontFamily.Mono}
          numberOfLines={1}
          style={styles.label}
        >
          {row.valueLabel}
        </Text>
        {href === null ? null : (
          <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
        )}
      </View>
    </CardRow>
  )
  if (href === null) return body
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${row.name}, ${row.valueLabel}`}
      onPress={handlePress}
    >
      {body}
    </Pressable>
  )
}

export const ValueSourceSheet = ({ chain }: { chain: string | undefined }) => {
  const sheet = valueSourceSheetOfParam(chain)
  if (sheet === null) return <SettingsScroll>{null}</SettingsScroll>
  return (
    <SettingsScroll>
      <Section
        title={sheet.title}
        description="The highest layer that sets a value wins. Tap a layer to open it."
      >
        {sheet.chain.map((row) => (
          <ChainRow key={row.layer} row={row} />
        ))}
      </Section>
    </SettingsScroll>
  )
}

const styles = StyleSheet.create({
  name: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: space(2),
  },
  check: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 18,
  },
  value: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: space(1),
  },
  label: {
    flexShrink: 1,
  },
})
