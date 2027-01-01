import { ALL_ROUTINES } from '@dltech/atlas-client/backlog'
import { EBacklogState } from '@dltech/atlas-core'
import {
  Button,
  EButtonSize,
  EButtonVariant,
  ETextRole,
  ETextTone,
  Text,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack } from 'expo-router'
import { useHeaderHeight } from 'expo-router/build/react-navigation/elements/index'
import { useRef, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import type { SearchBarCommands } from 'react-native-screens'

import { TabScroll } from '../layout/tab-scroll'
import { useContentWidth } from '../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../navigation/header-options'
import { usePullRefresh } from '../routines/use-pull-refresh'
import { EBacklogScope, SHOW_ALL_ROUTINES_LABEL } from './backlog-empty-copy'
import { backlogFilterChoicesOf, backlogFilterOf } from './backlog-filter'
import { ADD_BACKLOG_ITEM_LABEL, backlogHeaderItemsOf } from './backlog-header-items'
import { BacklogList } from './backlog-list'
import { backlogReorderRouteOf, newBacklogItemRouteOf } from './backlog-routes'
import { useBacklogList } from './use-backlog-list'
import { useProjectRoutines } from './use-project-routines'

export const BacklogScreen = ({
  projectId,
  projectName,
}: {
  projectId: string
  projectName?: string | undefined
}) => {
  const barWidth = useContentWidth()
  const headerHeight = useHeaderHeight()
  const [choice, setChoice] = useState(ALL_ROUTINES)
  const routines = useProjectRoutines(projectId)
  const filter = backlogFilterOf({ choice, routines })
  const backlog = useBacklogList({ projectId, routineId: filter.routineId })
  const { refreshing, handleRefresh } = usePullRefresh({
    settled: backlog.settled,
    reload: backlog.reload,
  })

  const handleAdd = () =>
    router.push(newBacklogItemRouteOf({ projectId, routineId: filter.routineId }))
  const handleShowAll = () => setChoice(ALL_ROUTINES)
  const handleReorder = () => router.push(backlogReorderRouteOf({ projectId, routine: choice }))
  const reorderable =
    backlog.search === '' &&
    (backlog.items?.filter((item) => item.state !== EBacklogState.NeedsDecision).length ?? 0) > 1
  const searchBar = useRef<SearchBarCommands>(null)
  const handleSearch = (event: { nativeEvent: { text: string } }) =>
    backlog.handleSearch(event.nativeEvent.text)
  const handleCancelSearch = () => backlog.handleSearch('')
  const handleClearSearch = () => {
    searchBar.current?.cancelSearch()
    backlog.handleSearch('')
  }

  const headerItems = () =>
    backlogHeaderItemsOf({
      choices: backlogFilterChoicesOf(routines),
      choice,
      onChoose: setChoice,
      onReorder: reorderable ? handleReorder : undefined,
      onAdd: handleAdd,
    })

  return (
    <TabScroll
      refreshing={refreshing}
      onRefresh={handleRefresh}
      avoidsKeyboard
      headerSearchTop={headerHeight}
    >
      <Stack.Screen
        options={{
          ...pushedHeaderOptionsOf({ title: 'Backlog', barWidth, buttons: 3 }),
          unstable_headerRightItems: headerItems,
          headerSearchBarOptions: {
            ref: searchBar,
            placement: 'integratedButton',
            placeholder: 'Search the backlog',
            hideNavigationBar: false,
            onChangeText: handleSearch,
            onCancelButtonPress: handleCancelSearch,
          },
          headerRight:
            Platform.OS === 'ios'
              ? undefined
              : () => (
                  <Button
                    label={ADD_BACKLOG_ITEM_LABEL}
                    variant={EButtonVariant.Ghost}
                    size={EButtonSize.Sm}
                    onPress={handleAdd}
                  />
                ),
        }}
      />
      {projectName === undefined && filter.name === undefined ? null : (
        <View style={styles.context}>
          <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.contextText}>
            {[projectName, filter.name].filter((part) => part !== undefined).join(' · ')}
          </Text>
          {filter.name === undefined ? null : (
            <Button
              label={SHOW_ALL_ROUTINES_LABEL}
              variant={EButtonVariant.Ghost}
              size={EButtonSize.Sm}
              onPress={handleShowAll}
            />
          )}
        </View>
      )}
      <BacklogList
        backlog={backlog}
        scope={filter.routineId === undefined ? EBacklogScope.Project : EBacklogScope.Filtered}
        filterName={filter.name}
        onAdd={handleAdd}
        onShowAll={handleShowAll}
        onReorder={handleReorder}
        onClearSearch={handleClearSearch}
      />
    </TabScroll>
  )
}

const styles = StyleSheet.create({
  context: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
    justifyContent: 'space-between',
    paddingHorizontal: space(1),
  },
  contextText: {
    flexShrink: 1,
  },
})
