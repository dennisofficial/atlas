import { EFontWeight, ETextRole, Icon, Rule, Text, useTheme } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { FolderGit2, FolderX, type LucideIcon, Settings, SquarePen } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { ProjectPhoto } from '../projects/project-photo'
import { Chevron, Count, headerStyles, RowButton } from './header-parts'
import {
  EProjectHeaderAction,
  projectChevronLabelOf,
  projectHeaderActionsOf,
} from './project-header-actions'
import { ProjectHeaderMenu } from './project-header-menu'
import type { ISessionSection } from './session-sections'
import { UnreadPill } from './unread-pill'

const HEADER_ICON_SIZE = 16
export const HEADER_PHOTO_SIZE = 20

const ACTION_ICONS: Record<EProjectHeaderAction, LucideIcon> = {
  [EProjectHeaderAction.Settings]: Settings,
  [EProjectHeaderAction.NewSession]: SquarePen,
}

const ProjectGlyph = ({ section }: { section: ISessionSection }) => {
  const theme = useTheme()
  if (section.photoUrl !== null) {
    return (
      <ProjectPhoto uri={section.photoUrl} size={HEADER_PHOTO_SIZE} cornerRadius={radius(0.6)} />
    )
  }
  return (
    <View style={styles.glyph}>
      <Icon
        icon={section.projectId === null ? FolderX : FolderGit2}
        color={theme.mutedForeground}
        size={HEADER_ICON_SIZE}
      />
    </View>
  )
}

export type TProjectHeaderProps = {
  section: ISessionSection
  surface: string
  onToggle: () => void
  onNewSession: (projectId: string | null) => void
  onOpenSettings: (projectId: string) => void
  onReorder: () => void
  onChangePhoto: (projectId: string) => void
  onOpenArchive: (project: { projectId: string; projectName: string }) => void
  onOpenBacklog: (project: { projectId: string; projectName: string }) => void
}

export const ProjectHeader = ({
  section,
  surface,
  onToggle,
  onNewSession,
  onOpenSettings,
  onReorder,
  onChangePhoto,
  onOpenArchive,
  onOpenBacklog,
}: TProjectHeaderProps) => {
  const theme = useTheme()
  const projectId = section.projectId
  const actions = projectHeaderActionsOf({ projectId, title: section.title })

  const handleAction = (action: EProjectHeaderAction) => {
    if (action === EProjectHeaderAction.NewSession) {
      onNewSession(projectId)
      return
    }
    if (projectId !== null) onOpenSettings(projectId)
  }

  const handleChangePhoto = () => {
    if (projectId !== null) onChangePhoto(projectId)
  }

  const handleOpenArchive = () => {
    if (projectId !== null) onOpenArchive({ projectId, projectName: section.title })
  }

  const handleOpenBacklog = () => {
    if (projectId !== null) onOpenBacklog({ projectId, projectName: section.title })
  }

  const row = (
    <View style={headerStyles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: section.expanded }}
        onPress={onToggle}
        style={({ pressed }) => [
          styles.name,
          pressed ? { backgroundColor: theme.sidebarAccent } : null,
        ]}
      >
        <ProjectGlyph section={section} />
        <Text
          size={ETextRole.Sm}
          weight={EFontWeight.Medium}
          numberOfLines={1}
          style={styles.label}
        >
          {section.title}
        </Text>
      </Pressable>
      <Rule />
      {actions.map(({ action, label }) => (
        <RowButton key={action} label={label} onPress={() => handleAction(action)}>
          <Icon icon={ACTION_ICONS[action]} color={theme.mutedForeground} size={HEADER_ICON_SIZE} />
        </RowButton>
      ))}
      <UnreadPill count={section.unread} />
      <Count value={section.count} />
      <RowButton
        label={projectChevronLabelOf({ expanded: section.expanded })}
        expanded={section.expanded}
        onPress={onToggle}
      >
        <Chevron open={section.expanded} color={theme.mutedForeground} size={14} />
      </RowButton>
    </View>
  )

  if (projectId === null) return row
  return (
    <ProjectHeaderMenu
      surface={surface}
      onReorder={onReorder}
      onChangePhoto={handleChangePhoto}
      onOpenArchive={handleOpenArchive}
      onOpenBacklog={handleOpenBacklog}
    >
      {row}
    </ProjectHeaderMenu>
  )
}

const styles = StyleSheet.create({
  name: {
    alignItems: 'center',
    borderRadius: radius(0.8),
    flexDirection: 'row',
    flexShrink: 1,
    gap: space(1.5),
    height: 24,
  },
  glyph: {
    alignItems: 'center',
    height: HEADER_PHOTO_SIZE,
    justifyContent: 'center',
    width: HEADER_PHOTO_SIZE,
  },
  label: {
    flexShrink: 1,
  },
})
