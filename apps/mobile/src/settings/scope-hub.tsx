import {
  ESettingsScopeKind,
  entryOfScope,
  filterNav,
  type TSettingsScopeRef,
} from '@dltech/atlas-client/settings'
import { router, Stack } from 'expo-router'
import { type ReactNode, useState } from 'react'

import { useContentWidth } from '../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../navigation/header-options'
import { useScopeDirectory } from './scope-directory-provider'
import { iconOfPage } from './scope-nav-icons'
import { scopeNavOf } from './scope-nav'
import { ScopeSwitcherRow } from './scope-switcher-row'
import { NavRow, Section } from './settings-parts'
import { SettingsScroll } from './settings-scroll'

export const ScopeHub = ({ scope, footer }: { scope: TSettingsScopeRef; footer?: ReactNode }) => {
  const barWidth = useContentWidth()
  const { directory } = useScopeDirectory()
  const [query, setQuery] = useState('')
  const entry = entryOfScope({ directory, scope })
  const groups = filterNav({ groups: scopeNavOf(scope), query })
  const titled = scope.kind !== ESettingsScopeKind.Personal && entry !== null

  const handleSearch = (event: { nativeEvent: { text: string } }) =>
    setQuery(event.nativeEvent.text)
  const handleCancelSearch = () => setQuery('')

  return (
    <SettingsScroll top={<ScopeSwitcherRow scope={scope} />}>
      <Stack.Screen
        options={{
          ...(titled ? pushedHeaderOptionsOf({ title: entry.name, barWidth }) : {}),
          headerSearchBarOptions: {
            placement: 'integratedButton',
            placeholder: 'Search settings',
            onChangeText: handleSearch,
            onCancelButtonPress: handleCancelSearch,
          },
        }}
      />
      {groups.map((group, index) => (
        <Section key={group.label ?? `group-${index}`} title={group.label}>
          {group.items.map((item) => (
            <NavRow
              key={item.page}
              label={item.label}
              icon={iconOfPage({ kind: scope.kind, page: item.page })}
              onPress={() => router.push(item.href)}
            />
          ))}
        </Section>
      ))}
      {footer}
    </SettingsScroll>
  )
}
