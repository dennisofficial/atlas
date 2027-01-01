import { NO_PROJECT_PRESELECTION } from '@dltech/atlas-client/session'
import { ETextRole, ETextTone, Text, useTheme, Spinner } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { useCallback, useEffect, useMemo } from 'react'
import { SectionList, StyleSheet, View } from 'react-native'
import { LayoutAnimationConfig } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { backlogRouteOf } from '../backlog/backlog-routes'
import { AnimatedListCell, AnimatedListItem, useFreshKeys } from './animated-list-cell'
import { archivedHrefOf } from './archive-route'
import { ArchiveUndoBar } from './archive-undo-bar'
import { CardTint, useGroupSurface } from './card-tint'
import { ActiveCellProvider, useCenterActiveRow } from './center-active-row'
import { DoneToggle } from './done-toggle'
import { drawerReposOf } from './drawer-repos'
import { EmptyProjectRow } from './empty-project-row'
import { IndentGuides } from './indent-guides'
import { EListStatus, listStatusOf } from './list-status'
import { EWorkKind, type ISessionEntry } from './session-groups'
import { publishSessionPartition } from './session-info-store'
import { SectionHeader } from './section-header'
import { headerCardEdgesOf, rowCardEdgesOf, selectedGroupKeyOf } from './selected-card'
import { BucketProjectLabel } from './session-row'
import { LIST_EDGE_INSET, LIST_ROW_GAP } from './session-row-layout'
import { EItemKind, type SectionItem, sectionsOf } from './session-sections'
import { SearchField } from './search-field'
import { SessionRowCell, type TArchiveRequest } from './session-row-cell'
import { useSessionsDrawer } from './sessions-drawer-state'
import { useArchiveSession } from './use-archive-session'
import { useRenameSession } from './use-rename-session'
import { useRepoTracking } from './use-repo-tracking'
import { ELoadState, useSessions } from './use-sessions'
import { useToggledSections } from './use-toggled-sections'
import { useProjectPhoto } from '../projects/use-project-photo'
import { useStableCallback } from '../thread/session/stable-values'

const handleNewSession = (projectId: string | null) =>
  router.push({ pathname: '/new', params: { project: projectId ?? NO_PROJECT_PRESELECTION } })

const handleOpenProjectSettings = (projectId: string) =>
  router.push(`/project-settings/${projectId}`)

const handleReorderProjects = () => router.push('/reorder-projects')

const handleOpenDetails = (sessionId: string) =>
  router.push(`/session-info/${encodeURIComponent(sessionId)}`)

const handleOpenArchive = (project: { projectId: string; projectName: string }) =>
  router.push(archivedHrefOf(project))

const handleOpenBacklog = (project: { projectId: string; projectName: string }) =>
  router.push(backlogRouteOf(project))

const ListStatusView = ({ status, onRetry }: { status: EListStatus; onRetry: () => void }) => {
  const theme = useTheme()
  if (status === EListStatus.Ready) return null
  if (status === EListStatus.Loading) {
    return (
      <View style={styles.status}>
        <Spinner color={theme.primary} size={20} />
      </View>
    )
  }
  if (status === EListStatus.Failed) {
    return (
      <View style={styles.status}>
        <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
          Sessions could not be loaded.
        </Text>
        <Text size={ETextRole.Sm} tone={ETextTone.Muted} onPress={onRetry}>
          Tap to try again.
        </Text>
      </View>
    )
  }
  return (
    <View style={styles.status}>
      <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
        {status === EListStatus.NoMatches
          ? 'No matching sessions.'
          : 'No sessions yet. Tap + to start one.'}
      </Text>
    </View>
  )
}

export const SessionsList = ({
  activeId,
  onOpen,
  onQueryChange,
  query,
  showsSearchField,
}: {
  activeId: string | null
  onOpen: (entry: ISessionEntry) => void
  onQueryChange: (text: string) => void
  query: string
  showsSearchField: boolean
}) => {
  const theme = useTheme()
  const cardSurface = useGroupSurface({ selected: true })
  const insets = useSafeAreaInsets()
  const { partition, loadState, reload, now, setArchiveOverride } = useSessions()
  const repos = useMemo(() => drawerReposOf({ partition }), [partition])
  const { tracking, refresh: refreshTracking } = useRepoTracking({ repos })
  const { handleArchive, handleUndo, failure, undo } = useArchiveSession({
    setArchiveOverride,
    reload,
    onReopen: onOpen,
  })
  const { handleRename, failure: renameFailure } = useRenameSession({ reload })
  const { handleChangePhoto, failure: photoFailure } = useProjectPhoto({ onChanged: reload })
  const { toggled, toggle: handleToggle } = useToggledSections()
  useEffect(() => {
    publishSessionPartition(partition)
  }, [partition])
  const sections = useMemo(
    () => sectionsOf({ partition, query, toggled }),
    [partition, query, toggled],
  )
  const selectedKey = useMemo(
    () => selectedGroupKeyOf({ groups: partition.groups, activeId }),
    [partition, activeId],
  )
  const keys = useMemo(
    () => sections.flatMap((section) => section.data.map((item) => item.key)),
    [sections],
  )
  const fresh = useFreshKeys(keys)
  const { open } = useSessionsDrawer()
  useEffect(() => {
    if (open) refreshTracking()
  }, [open, refreshTracking])
  const { listRef, cellReport, handleListLayout, handleScrollToIndexFailed } = useCenterActiveRow({
    sections,
    activeId,
    open,
  })

  const status = listStatusOf({
    loading: loadState === ELoadState.Loading,
    failed: loadState === ELoadState.Failed,
    hasSessions: sections.some((section) => section.count > 0),
    searching: query.trim().length > 0,
  })

  const header = (
    <View style={styles.header}>
      {showsSearchField ? <SearchField value={query} onChangeText={onQueryChange} /> : null}
      {[failure, renameFailure, photoFailure].map((message) =>
        message === null ? null : (
          <Text key={message} size={ETextRole.Sm} tone={ETextTone.Destructive}>
            {message}
          </Text>
        ),
      )}
    </View>
  )

  const openSession = useStableCallback((entry: ISessionEntry) => onOpen(entry))
  const archiveSession = useStableCallback((request: TArchiveRequest) => {
    void handleArchive(request)
  })
  const renameSession = useStableCallback((entry: ISessionEntry) => handleRename(entry))
  const handleKeyExtractor = useCallback((item: SectionItem) => item.key, [])

  const renderItem = useCallback(
    ({ item, surface }: { item: SectionItem; surface: string }) => {
      if (item.kind === EItemKind.ProjectLabel) return <BucketProjectLabel name={item.name} />
      if (item.kind === EItemKind.EmptyProject) {
        return <EmptyProjectRow onStartSession={() => handleNewSession(item.projectId)} />
      }
      if (item.kind === EItemKind.DoneToggle) {
        return (
          <IndentGuides depth={item.depth}>
            <DoneToggle
              count={item.count}
              open={item.open}
              onPress={() => handleToggle(item.key)}
            />
          </IndentGuides>
        )
      }
      return (
        <SessionRowCell
          entry={item.entry}
          depth={item.depth}
          surface={surface}
          now={now}
          polled={
            item.entry.work.kind === EWorkKind.PullRequest &&
            tracking.isPolled(item.entry.work.pullRequest.repo)
          }
          selected={item.entry.id === activeId}
          onOpen={openSession}
          onArchive={archiveSession}
          onRename={renameSession}
          onDetails={handleOpenDetails}
        />
      )
    },
    [activeId, archiveSession, now, openSession, renameSession, handleToggle, tracking],
  )

  return (
    <ActiveCellProvider value={cellReport}>
      <View style={styles.frame}>
        <LayoutAnimationConfig skipEntering skipExiting>
          <SectionList
            ref={listRef}
            onLayout={handleListLayout}
            onScrollToIndexFailed={handleScrollToIndexFailed}
            style={{ backgroundColor: theme.sidebar }}
            contentContainerStyle={[styles.list, { paddingBottom: space(8) + insets.bottom }]}
            keyboardDismissMode={showsSearchField ? 'on-drag' : 'none'}
            contentInsetAdjustmentBehavior="automatic"
            // iOS 27 scrolls this list to the top on any tap on the native bar, header buttons included.
            // ScrollToTopGuard and a UIControl overlay both failed on the iPhone Duo; only this holds.
            // Do not remove. https://github.com/react/react-native/issues/56061
            scrollsToTop={false}
            sections={sections}
            keyExtractor={handleKeyExtractor}
            CellRendererComponent={AnimatedListCell}
            stickySectionHeadersEnabled={false}
            ListHeaderComponent={header}
            ListFooterComponent={<ListStatusView status={status} onRetry={() => void reload()} />}
            renderSectionHeader={({ section }) => (
              <SectionHeader
                section={section}
                card={
                  section.key === selectedKey
                    ? headerCardEdgesOf({ rows: section.data.length })
                    : null
                }
                tracking={tracking}
                onToggle={handleToggle}
                onNewSession={handleNewSession}
                onOpenSettings={handleOpenProjectSettings}
                onReorder={handleReorderProjects}
                onChangePhoto={(projectId) => void handleChangePhoto(projectId)}
                onOpenArchive={handleOpenArchive}
                onOpenBacklog={handleOpenBacklog}
              />
            )}
            renderItem={({ item, index, section }) => (
              <AnimatedListItem fresh={fresh.has(item.key)}>
                <CardTint
                  edges={
                    section.key === selectedKey
                      ? rowCardEdgesOf({ index, rows: section.data.length })
                      : null
                  }
                >
                  {renderItem({
                    item,
                    surface: section.key === selectedKey ? cardSurface : theme.sidebar,
                  })}
                </CardTint>
              </AnimatedListItem>
            )}
          />
        </LayoutAnimationConfig>
        <ArchiveUndoBar undo={undo} onUndo={handleUndo} />
      </View>
    </ActiveCellProvider>
  )
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
  },
  header: {
    gap: space(1),
  },
  list: {
    gap: LIST_ROW_GAP,
    padding: LIST_EDGE_INSET,
  },
  status: {
    alignItems: 'center',
    gap: space(2),
    paddingTop: space(12),
  },
})
