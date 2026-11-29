import {
  ESettingsScopeKind,
  type ISandboxUsageRow,
  sandboxUsageOf,
  type TSettingsScopeRef,
} from '@dltech/atlas-client/settings'
import {
  Button,
  CardRow,
  EButtonSize,
  EButtonVariant,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { useAuth } from '../auth/auth-provider'
import { EResourceState } from './api-resource-state'
import { mobileHrefOfWebPath } from './mobile-scope-routes'
import { Section } from './settings-parts'
import { useApiResource } from './use-api-resource'

const USED_BY_TITLE = 'Used by'

const descriptionOf = (viewer: TSettingsScopeRef): string =>
  viewer.kind === ESettingsScopeKind.Group
    ? 'Projects in this group that set their own value.'
    : 'Scopes below Personal that set their own value.'

const UsageRow = ({ row }: { row: ISandboxUsageRow }) => {
  const theme = useTheme()
  const href = mobileHrefOfWebPath(row.href)
  const handlePress = () => {
    if (href !== null) router.push(href)
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${row.scopeName} overrides ${row.subject}`}
      onPress={handlePress}
    >
      <CardRow>
        <View style={styles.copy}>
          <Text size={ETextRole.Base}>{`${row.scopeName} overrides ${row.subject}`}</Text>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            {row.detail}
          </Text>
        </View>
        <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
      </CardRow>
    </Pressable>
  )
}

const NoteRow = ({ children }: { children: string }) => (
  <CardRow>
    <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.copy}>
      {children}
    </Text>
  </CardRow>
)

export const SandboxUsageSection = ({ viewer }: { viewer: TSettingsScopeRef }) => {
  const { api } = useAuth()
  const { state, data, reload } = useApiResource({
    load: () =>
      api === undefined ? Promise.resolve(null) : api.projectGroups.sandboxUsage.query(),
    deps: [api],
  })
  if (data === null && state !== EResourceState.Failed) return null
  if (data === null) {
    return (
      <Section title={USED_BY_TITLE} description={descriptionOf(viewer)}>
        <CardRow>
          <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.copy}>
            Could not load what uses this.
          </Text>
          <Button
            label="Retry"
            variant={EButtonVariant.Outline}
            size={EButtonSize.Sm}
            onPress={reload}
          />
        </CardRow>
      </Section>
    )
  }
  const { rows, footer } = sandboxUsageOf({ usage: data, viewer })
  const notes = [
    ...(rows.length === 0 ? ['Nothing below overrides these values.'] : []),
    ...(footer === null ? [] : [footer]),
  ]
  return (
    <Section title={USED_BY_TITLE} description={descriptionOf(viewer)}>
      {[
        ...rows.map((row) => <UsageRow key={row.id} row={row} />),
        ...notes.map((note) => <NoteRow key={note}>{note}</NoteRow>),
      ]}
    </Section>
  )
}

const styles = StyleSheet.create({
  copy: {
    flexShrink: 1,
    gap: space(0.5),
  },
})
