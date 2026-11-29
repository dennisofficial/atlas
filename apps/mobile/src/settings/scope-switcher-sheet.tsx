import {
  filterScopeDirectory,
  type IScopeEntry,
  isSameSettingsScope,
} from '@dltech/atlas-client/settings'
import { EFontWeight, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack } from 'expo-router'
import { Check } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import {
  type IScopeSwitcherParams,
  mobileScopeHubOf,
  scopeOfSwitcherParams,
} from './mobile-scope-routes'
import { useScopeDirectory } from './scope-directory-provider'
import { ScopeTile } from './scope-switcher-row'
import { Section } from './settings-parts'
import { SettingsScroll } from './settings-scroll'

const EntryRow = ({
  entry,
  selected,
  onPick,
}: {
  entry: IScopeEntry
  selected: boolean
  onPick: (entry: IScopeEntry) => void
}) => {
  const theme = useTheme()
  const handlePress = () => onPick(entry)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={entry.name}
      accessibilityState={{ selected }}
      onPress={handlePress}
      style={styles.entry}
    >
      <ScopeTile kind={entry.scope.kind} />
      <View style={styles.text}>
        <Text size={ETextRole.Base} weight={EFontWeight.Medium} numberOfLines={1}>
          {entry.name}
        </Text>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
          {entry.detail}
        </Text>
      </View>
      {selected ? <Icon icon={Check} color={theme.foreground} size={18} /> : null}
    </Pressable>
  )
}

export const ScopeSwitcherSheet = ({ params }: { params: IScopeSwitcherParams }) => {
  const { directory } = useScopeDirectory()
  const [query, setQuery] = useState('')
  const current = scopeOfSwitcherParams(params)
  const shown = filterScopeDirectory({ directory, query })

  const handleSearch = (event: { nativeEvent: { text: string } }) =>
    setQuery(event.nativeEvent.text)
  const handleCancelSearch = () => setQuery('')
  const handlePick = (entry: IScopeEntry) => {
    router.dismiss()
    if (isSameSettingsScope({ a: entry.scope, b: current })) return
    router.replace(mobileScopeHubOf(entry.scope))
  }

  const sections = [
    { title: 'Personal', entries: [shown.personal] },
    { title: 'Groups', entries: shown.groups },
    { title: 'Projects', entries: shown.projects },
  ].filter((section) => section.entries.length > 0)

  return (
    <SettingsScroll>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placement: 'integratedButton',
            placeholder: 'Search scopes',
            onChangeText: handleSearch,
            onCancelButtonPress: handleCancelSearch,
          },
        }}
      />
      {sections.map((section) => (
        <Section key={section.title} title={section.title}>
          {section.entries.map((entry) => (
            <EntryRow
              key={entry.name + entry.detail}
              entry={entry}
              selected={isSameSettingsScope({ a: entry.scope, b: current })}
              onPick={handlePick}
            />
          ))}
        </Section>
      ))}
    </SettingsScroll>
  )
}

const styles = StyleSheet.create({
  entry: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
    minHeight: 56,
    paddingHorizontal: space(4),
    paddingVertical: space(2),
  },
  text: {
    flex: 1,
    flexShrink: 1,
  },
})
