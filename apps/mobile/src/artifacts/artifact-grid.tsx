import type { ArtifactSummary } from '@dltech/atlas-wire/web'
import { useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { ReactElement } from 'react'
import { FlatList, RefreshControl, StyleSheet } from 'react-native'

import { useContentWidth } from '../layout/use-content-width'
import { ArtifactCard } from './artifact-card'
import {
  ARTIFACT_GRID_GAP,
  artifactCellWidthOf,
  artifactColumnCountOf,
} from './artifact-grid-layout'

const CONTENT_MAX_WIDTH = 720

export const ArtifactGrid = ({
  artifacts,
  now,
  refreshing,
  onRefresh,
  onOpen,
  header,
  empty,
}: {
  artifacts: ArtifactSummary[]
  now: number
  refreshing: boolean
  onRefresh: () => void
  onOpen: (artifact: ArtifactSummary) => void
  header: ReactElement | undefined
  empty: ReactElement | undefined
}) => {
  const theme = useTheme()
  const contentWidth = Math.min(useContentWidth(), CONTENT_MAX_WIDTH) - space(4) * 2
  const columns = artifactColumnCountOf({ width: contentWidth })
  const width = artifactCellWidthOf({ width: contentWidth, columns })
  return (
    <FlatList
      key={columns}
      data={artifacts}
      numColumns={columns}
      keyExtractor={(artifact) => artifact.subdomain}
      windowSize={5}
      scrollsToTop={false}
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.scroll}
      columnWrapperStyle={columns > 1 ? styles.row : undefined}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />
      }
      renderItem={({ item }) => (
        <ArtifactCard artifact={item} now={now} width={width} onOpen={() => onOpen(item)} />
      )}
    />
  )
}

const styles = StyleSheet.create({
  scroll: {
    alignSelf: 'center',
    gap: space(5),
    maxWidth: CONTENT_MAX_WIDTH,
    padding: space(4),
    paddingBottom: space(10),
    width: '100%',
  },
  row: {
    gap: ARTIFACT_GRID_GAP,
  },
})
