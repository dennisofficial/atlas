import { entryOfScope, type TSettingsScopeRef } from '@dltech/atlas-client/settings'
import {
  Card,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { ChevronsUpDown } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { scopeSwitcherParamsOf } from './mobile-scope-routes'
import { useScopeDirectory } from './scope-directory-provider'
import { SCOPE_KIND_ICONS } from './scope-nav-icons'

export const SCOPE_TILE_SIZE = 36

export const ScopeTile = ({ kind }: { kind: TSettingsScopeRef['kind'] }) => {
  const theme = useTheme()
  return (
    <View style={[styles.tile, { backgroundColor: theme.muted }]}>
      <Icon icon={SCOPE_KIND_ICONS[kind]} color={theme.mutedForeground} size={18} />
    </View>
  )
}

export const ScopeSwitcherRow = ({ scope }: { scope: TSettingsScopeRef }) => {
  const theme = useTheme()
  const { directory } = useScopeDirectory({ refresh: true })
  const entry = entryOfScope({ directory, scope })

  const handlePress = () =>
    router.push({ pathname: '/settings/scope-switcher', params: scopeSwitcherParamsOf(scope) })

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Switch scope, ${entry?.name ?? scope.kind}`}
      onPress={handlePress}
    >
      <Card style={styles.card}>
        <ScopeTile kind={scope.kind} />
        <View style={styles.text}>
          <Text size={ETextRole.Base} weight={EFontWeight.Medium} numberOfLines={1}>
            {entry?.name ?? ' '}
          </Text>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
            {entry?.caption ?? ' '}
          </Text>
        </View>
        <Icon icon={ChevronsUpDown} color={theme.mutedForeground} size={16} />
      </Card>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
    padding: space(3),
  },
  tile: {
    alignItems: 'center',
    borderRadius: radius(1),
    height: SCOPE_TILE_SIZE,
    justifyContent: 'center',
    width: SCOPE_TILE_SIZE,
  },
  text: {
    flex: 1,
    flexShrink: 1,
  },
})
