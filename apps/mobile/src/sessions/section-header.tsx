import { pollingNoticeOf, type RepoTrackingIndex } from '@dltech/atlas-core'
import { ETextRole, ETextTone, Rule, Text, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { Pressable, View } from 'react-native'

import { CardTint, useGroupSurface } from './card-tint'
import { Chevron, Count, headerStyles } from './header-parts'
import { PollingNotice } from './polling-notice'
import { ProjectHeader } from './project-header'
import type { ICardEdges } from './selected-card'
import { ESectionKind, type ISessionSection } from './session-sections'

const BucketHeader = ({
  section,
  onToggle,
}: {
  section: ISessionSection
  onToggle: () => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: section.expanded }}
      onPress={onToggle}
      style={({ pressed }) => [
        headerStyles.header,
        pressed ? { backgroundColor: theme.sidebarAccent } : null,
      ]}
    >
      <Chevron open={section.expanded} color={theme.mutedForeground} size={16} />
      <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
        {section.title}
      </Text>
      {section.hint !== null ? (
        <Text size={ETextRole.Xs} color={withAlpha({ color: theme.mutedForeground, alpha: 0.7 })}>
          {section.hint}
        </Text>
      ) : null}
      <Rule />
      <Count value={section.count} />
    </Pressable>
  )
}

export const SectionHeader = ({
  section,
  card,
  tracking,
  onToggle,
  onNewSession,
  onOpenSettings,
  onReorder,
  onChangePhoto,
  onOpenArchive,
  onOpenBacklog,
}: {
  section: ISessionSection
  card: ICardEdges | null
  tracking: RepoTrackingIndex
  onToggle: (key: string) => void
  onNewSession: (projectId: string | null) => void
  onOpenSettings: (projectId: string) => void
  onReorder: () => void
  onChangePhoto: (projectId: string) => void
  onOpenArchive: (project: { projectId: string; projectName: string }) => void
  onOpenBacklog: (project: { projectId: string; projectName: string }) => void
}) => {
  const handleToggle = () => onToggle(section.key)
  const surface = useGroupSurface({ selected: card !== null })
  const header =
    section.kind !== ESectionKind.Project ? (
      <BucketHeader section={section} onToggle={handleToggle} />
    ) : (
      <ProjectHeader
        section={section}
        surface={surface}
        onToggle={handleToggle}
        onNewSession={onNewSession}
        onOpenSettings={onOpenSettings}
        onReorder={onReorder}
        onChangePhoto={onChangePhoto}
        onOpenArchive={onOpenArchive}
        onOpenBacklog={onOpenBacklog}
      />
    )
  const notice =
    section.kind !== ESectionKind.Project
      ? undefined
      : pollingNoticeOf({ repos: section.repos, tracking })
  return (
    <View style={{ marginTop: section.gapBefore }}>
      <CardTint edges={card}>
        <View>
          {header}
          {notice === undefined ? null : (
            <PollingNotice
              key={notice.repoFullName}
              repoFullName={notice.repoFullName}
              installUrl={notice.installUrl}
            />
          )}
        </View>
      </CardTint>
    </View>
  )
}
