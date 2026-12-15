import type { SessionSummary } from '@dltech/atlas-protocol'
import {
  Button,
  CardRow,
  EButtonSize,
  EButtonVariant,
  ETextRole,
  ETextTone,
  Text,
} from '@dltech/atlas-ui-native'
import { Pressable, StyleSheet } from 'react-native'

import { archiveExcerptOf, archiveMetaOf, archiveTitleOf } from './archive-row-model'

export const ArchiveRow = ({
  summary,
  projectName,
  now,
  onOpen,
  onRestore,
}: {
  summary: SessionSummary
  projectName: string | null
  now: number
  onOpen: () => void
  onRestore: () => void
}) => {
  const excerpt = archiveExcerptOf(summary)
  return (
    <CardRow>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={archiveTitleOf(summary)}
        onPress={onOpen}
        style={styles.copy}
      >
        <Text size={ETextRole.Base} numberOfLines={1}>
          {archiveTitleOf(summary)}
        </Text>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
          {archiveMetaOf({ summary, projectName, now })}
        </Text>
        {excerpt === null ? null : (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={2}>
            {excerpt}
          </Text>
        )}
      </Pressable>
      <Button
        label="Restore"
        size={EButtonSize.Sm}
        variant={EButtonVariant.Outline}
        onPress={onRestore}
      />
    </CardRow>
  )
}

const styles = StyleSheet.create({
  copy: {
    flexShrink: 1,
    gap: 2,
  },
})
