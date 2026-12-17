import { SIDEBAR_DENSITY_TITLE } from '@dltech/atlas-client/stream'
import {
  Button,
  EButtonSize,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  Text,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { Archive, PanelLeft, SlidersHorizontal } from 'lucide-react-native'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { usePosture } from '../layout/use-posture'
import { AccountButton } from '../navigation/account-button'
import { NewSessionButton } from '../navigation/new-session-button'
import { showsHideSessionsButtonOf } from './drawer-layout'
import { archivedHrefOf } from './archive-route'
import { SearchField } from './search-field'
import { nextSessionDensityOf } from './session-density'
import type { ISessionEntry } from './session-groups'
import { useSessionsDrawer } from './sessions-drawer-state'
import { SessionsList } from './sessions-list'
import { useSessionDensity } from './use-session-density'

export const SessionsDrawerShell = ({
  activeId,
  onOpen,
}: {
  activeId: string | null
  onOpen: (entry: ISessionEntry) => void
}) => {
  const posture = usePosture()
  const insets = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const { setOpen } = useSessionsDrawer()
  const handleHide = () => setOpen(false)
  const { density, setDensity } = useSessionDensity()
  const handleDensity = () => setDensity(nextSessionDensityOf(density))
  return (
    <View style={[styles.content, { paddingTop: insets.top + space(2) }]}>
      <View style={styles.header}>
        <Text
          size={ETextRole.Lg}
          weight={EFontWeight.Semibold}
          numberOfLines={1}
          style={styles.title}
        >
          Sessions
        </Text>
        <View style={styles.actions}>
          <AccountButton />
          <Button
            label={`${SIDEBAR_DENSITY_TITLE}: ${density}`}
            icon={SlidersHorizontal}
            variant={EButtonVariant.Ghost}
            size={EButtonSize.IconLg}
            onPress={handleDensity}
          />
          <Button
            label="Archived sessions"
            icon={Archive}
            variant={EButtonVariant.Ghost}
            size={EButtonSize.IconLg}
            onPress={() => router.push(archivedHrefOf({}))}
          />
          <NewSessionButton />
          {showsHideSessionsButtonOf({ listLayout: posture.sessionsList, selected: activeId }) ? (
            <Button
              label="Hide sessions"
              icon={PanelLeft}
              variant={EButtonVariant.Ghost}
              size={EButtonSize.IconLg}
              onPress={handleHide}
            />
          ) : null}
        </View>
      </View>
      <View style={styles.search}>
        <SearchField value={query} onChangeText={setQuery} />
      </View>
      <View style={styles.list}>
        <SessionsList
          activeId={activeId}
          onOpen={onOpen}
          onQueryChange={setQuery}
          query={query}
          showsSearchField={false}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  actions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(1),
  },
  content: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    paddingBottom: space(1),
    paddingHorizontal: space(2),
  },
  list: {
    flex: 1,
  },
  search: {
    paddingHorizontal: space(2),
  },
  title: {
    flex: 1,
  },
})
