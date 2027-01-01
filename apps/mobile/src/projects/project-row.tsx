import { relativeTime } from '@dltech/atlas-client/settings'
import { EFontFamily, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { Project } from '@dltech/atlas-wire/web'
import { Settings } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { ProjectAvatar } from './project-avatar'
import { ProjectRowMenu } from './project-row-menu'

export const NO_REPOSITORY_LABEL = 'No repository'

export const ProjectRow = ({
  project,
  now,
  onNewSession,
  onSettings,
  onOpenArchive,
  onOpenBacklog,
}: {
  project: Project
  now: number
  onNewSession: () => void
  onSettings: () => void
  onOpenArchive: () => void
  onOpenBacklog: () => void
}) => {
  const theme = useTheme()
  return (
    <ProjectRowMenu
      onNewSession={onNewSession}
      onSettings={onSettings}
      onOpenArchive={onOpenArchive}
      onOpenBacklog={onOpenBacklog}
    >
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`New session in ${project.name}`}
          onPress={onNewSession}
          style={styles.main}
        >
          <ProjectAvatar
            key={project.photoUrl ?? project.repo}
            name={project.name}
            repo={project.repo}
            photoUrl={project.photoUrl}
          />
          <View style={styles.body}>
            <Text size={ETextRole.Base} numberOfLines={1}>
              {project.name}
            </Text>
            <Text
              size={ETextRole.Xs}
              tone={ETextTone.Muted}
              family={project.repo === null ? EFontFamily.Sans : EFontFamily.Mono}
              numberOfLines={1}
            >
              {project.repo ?? NO_REPOSITORY_LABEL}
            </Text>
            <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
              Updated {relativeTime({ from: project.updatedAt, now })}
            </Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${project.name} settings`}
          hitSlop={space(2)}
          onPress={onSettings}
          style={styles.settings}
        >
          <Icon icon={Settings} color={theme.mutedForeground} size={18} />
        </Pressable>
      </View>
    </ProjectRowMenu>
  )
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    minHeight: 64,
    paddingRight: space(3),
  },
  main: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: space(3),
    paddingLeft: space(4),
    paddingVertical: space(3),
  },
  body: {
    flexShrink: 1,
    gap: space(0.5),
  },
  settings: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
})
