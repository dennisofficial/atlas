import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { Stack, useLocalSearchParams } from 'expo-router'

import { useAuth } from '../../../auth/auth-provider'
import { TabScroll } from '../../../layout/tab-scroll'
import { openSession } from '../../../navigation/open-session'
import { useProjectsResource } from '../../../projects/use-projects'
import { ArchiveRow } from '../../../sessions/archive-row'
import { ARCHIVE_SEARCH_PLACEHOLDER, archiveStatusOf } from '../../../sessions/archive-query'
import { useArchiveSearch } from '../../../sessions/use-archive-search'
import { NoteRow } from '../../../settings/note-row'
import { ActionRow, Section } from '../../../settings/settings-parts'

export default function ArchivedSessionsScreen() {
  const { api } = useAuth()
  const { projectId, projectName } = useLocalSearchParams<{
    projectId?: string
    projectName?: string
  }>()
  const scoped = projectId !== undefined && projectId.length > 0
  const archive = useArchiveSearch({ projectId: scoped ? projectId : null })
  const projects = useProjectsResource({ api })
  const now = Date.now()
  const title = scoped ? 'Archived in this project' : 'Archived'

  const projectNameOf = (id: string | null): string | null => {
    if (id === null) return null
    if (scoped) return projectName ?? null
    return projects.projects.find((project) => project.id === id)?.name ?? null
  }

  const status = archiveStatusOf({
    loaded: archive.loaded,
    failed: archive.failed,
    searching: archive.query.trim().length > 0,
    count: archive.sessions.length,
  })

  return (
    <TabScroll>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placement: 'integratedButton',
            placeholder: ARCHIVE_SEARCH_PLACEHOLDER,
            onChangeText: (event) => archive.setQuery(event.nativeEvent.text),
            onCancelButtonPress: () => archive.setQuery(''),
          },
        }}
      />
      {archive.restoreFailure === null ? null : (
        <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
          {archive.restoreFailure}
        </Text>
      )}
      {archive.restored === null ? null : (
        <NoteRow text="Restored. It is back in the sessions list." />
      )}
      <Section title={title}>
        {status === null ? null : <NoteRow text={status} />}
        {archive.failed ? <ActionRow label="Try again" onPress={archive.reload} /> : null}
        {archive.sessions.map((summary) => (
          <ArchiveRow
            key={summary.sessionId}
            summary={summary}
            projectName={projectNameOf(summary.projectId)}
            now={now}
            onOpen={() => openSession(summary.sessionId)}
            onRestore={() => archive.restore(summary.sessionId)}
          />
        ))}
        {archive.loadingMore ? <NoteRow text="Loading more." /> : null}
        {archive.hasMore && !archive.loadingMore ? (
          <ActionRow label="Load older sessions" onPress={archive.loadMore} />
        ) : null}
      </Section>
    </TabScroll>
  )
}
