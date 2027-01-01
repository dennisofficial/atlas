import { EFontWeight, ETextRole, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import type { Project } from '@dltech/atlas-wire/web'
import { FolderGit2, GripVertical } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { ProjectPhoto } from '../project-photo'
import { DragRow, type IReorderDrag } from './drag-row'

const PHOTO_SIZE = 28

export const ReorderRow = ({
  project,
  index,
  count,
  drag,
  onLift,
  onCross,
  onDrop,
}: {
  project: Project
  index: number
  count: number
  drag: IReorderDrag
  onLift: () => void
  onCross: () => void
  onDrop: (move: { projectId: string; to: number }) => void
}) => {
  const theme = useTheme()
  return (
    <DragRow
      id={project.id}
      label={project.name}
      index={index}
      count={count}
      drag={drag}
      onLift={onLift}
      onCross={onCross}
      onDrop={({ id, to }) => onDrop({ projectId: id, to })}
    >
      {project.photoUrl === null || project.photoUrl === undefined ? (
        <View style={[styles.glyph, { backgroundColor: theme.muted }]}>
          <Icon icon={FolderGit2} color={theme.mutedForeground} size={16} />
        </View>
      ) : (
        <ProjectPhoto uri={project.photoUrl} size={PHOTO_SIZE} cornerRadius={radius(0.8)} />
      )}
      <Text size={ETextRole.Base} weight={EFontWeight.Medium} numberOfLines={1} style={styles.name}>
        {project.name}
      </Text>
      <Icon icon={GripVertical} color={theme.mutedForeground} size={18} />
    </DragRow>
  )
}

const styles = StyleSheet.create({
  glyph: {
    alignItems: 'center',
    borderRadius: radius(0.8),
    height: PHOTO_SIZE,
    justifyContent: 'center',
    width: PHOTO_SIZE,
  },
  name: {
    flex: 1,
  },
})
