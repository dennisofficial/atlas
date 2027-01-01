import { router } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import { backlogRouteOf } from '../backlog/backlog-routes'
import { TabScroll } from '../layout/tab-scroll'
import { EResourceState } from '../settings/api-resource-state'
import { NoteRow } from '../settings/note-row'
import { ActionRow, Section, StatusRows } from '../settings/settings-parts'
import { useReloadOnFocus } from '../skills/use-reload-on-focus'
import { archivedHrefOf } from '../sessions/archive-route'
import { NEW_PROJECT_ROUTE } from './new-project-flow'
import { newSessionRouteOf, projectSettingsRouteOf } from './project-routes'
import { ProjectRow } from './project-row'
import { useProjectsResource } from './use-projects'

export const NO_PROJECTS_NOTE = 'No projects yet. Atlas runs each session against a project.'

export const ProjectsScreen = () => {
  const { api } = useAuth()
  const { projects, state, reload } = useProjectsResource({ api })
  const [refreshing, setRefreshing] = useState(false)
  const now = Date.now()

  useReloadOnFocus(reload)

  useEffect(() => {
    if (refreshing && state !== EResourceState.Loading) setRefreshing(false)
  }, [refreshing, state])

  const handleRefresh = useCallback(() => {
    setRefreshing(true)
    reload()
  }, [reload])

  return (
    <TabScroll refreshing={refreshing} onRefresh={handleRefresh}>
      <StatusRows state={state} onRetry={reload} failure="Projects could not be loaded." />
      {state === EResourceState.Ready && projects.length === 0 ? (
        <Section title="Projects">
          <NoteRow text={NO_PROJECTS_NOTE} />
          <ActionRow label="New project" onPress={() => router.push(NEW_PROJECT_ROUTE)} />
        </Section>
      ) : null}
      {projects.length > 0 ? (
        <Section title="Projects">
          {projects.map((project) => (
            <ProjectRow
              key={project.id}
              project={project}
              now={now}
              onNewSession={() => router.push(newSessionRouteOf(project.id))}
              onSettings={() => router.push(projectSettingsRouteOf(project.id))}
              onOpenBacklog={() =>
                router.push(backlogRouteOf({ projectId: project.id, projectName: project.name }))
              }
              onOpenArchive={() =>
                router.push(archivedHrefOf({ projectId: project.id, projectName: project.name }))
              }
            />
          ))}
        </Section>
      ) : null}
    </TabScroll>
  )
}
