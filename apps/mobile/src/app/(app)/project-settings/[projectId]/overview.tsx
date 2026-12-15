import {
  identityOf,
  overviewDraftOf,
  overviewDraftsEqual,
  overviewSaveBodyOf,
  pickedAdditionalRepository,
  type IProjectOverviewDraft,
} from '@dltech/atlas-client/settings'
import type { Project, ProjectGroup, ProjectUpdate } from '@dltech/atlas-wire/web'
import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, Platform } from 'react-native'

import { useAuth } from '../../../../auth/auth-provider'
import { useGroupsData } from '../../../../groups/use-groups'
import {
  GroupChoice,
  ProjectPhotoSection,
  RepositoryFields,
} from '../../../../project-settings/overview-parts'
import { EProjectLoad, useProjectSettings } from '../../../../project-settings/use-project-settings'
import { RecentCommitsSection } from '../../../../project-settings/recent-commits-section'
import { useRecentCommits } from '../../../../project-settings/use-recent-commits'
import { archivedHrefOf } from '../../../../sessions/archive-route'
import { SESSIONS_HREF } from '../../../../navigation/tabs'
import { EResourceState } from '../../../../settings/api-resource-state'
import {
  ActionRow,
  EActionTone,
  NavRow,
  Row,
  Section,
  StatusRows,
} from '../../../../settings/settings-parts'
import { Archive } from 'lucide-react-native'
import { FieldRow } from '../../../../settings/field-row'
import { SaveFooter } from '../../../../settings/save-footer'
import { SaveStatus } from '../../../../settings/save-status'
import { ESaveState } from '../../../../settings/autosave-run'
import { useAutosave } from '../../../../settings/use-autosave'
import { SettingsScroll } from '../../../../settings/settings-scroll'

const confirmDelete = ({ name, onConfirm }: { name: string; onConfirm: () => void }) => {
  const message = 'Threads keep their sandboxes. This cannot be undone.'
  if (Platform.OS !== 'web') {
    Alert.alert(`Delete ${name}?`, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete project', style: 'destructive', onPress: onConfirm },
    ])
    return
  }
  if (window.confirm(`Delete ${name}? ${message}`)) onConfirm()
}

const ProjectForm = ({
  project,
  groups,
  onSave,
  onReload,
}: {
  project: Project
  groups: readonly ProjectGroup[]
  onSave: (payload: ProjectUpdate) => Promise<void>
  onReload: () => void
}) => {
  const { api } = useAuth()
  const { pickedRepository, pickedIndex } = useLocalSearchParams<{
    pickedRepository?: string
    pickedIndex?: string
  }>()
  const commits = useRecentCommits({ api, projectId: project.id })
  const now = Date.now()
  const [draft, setDraft] = useState<IProjectOverviewDraft>(() => overviewDraftOf(project))
  const { status, run } = useAutosave()
  const [failure, setFailure] = useState<string | null>(null)
  const identity = identityOf(project)
  useEffect(() => {
    if (pickedRepository === undefined || pickedIndex === undefined) return
    setDraft((current) => ({
      ...current,
      additionalRepositories: pickedAdditionalRepository({
        repositories: current.additionalRepositories,
        mainRepository: project.repo,
        index: Number(pickedIndex),
        value: pickedRepository,
      }),
    }))
    router.setParams({ pickedRepository: undefined, pickedIndex: undefined })
  }, [pickedRepository, pickedIndex, project.repo])
  const dirty = !overviewDraftsEqual({ left: draft, right: overviewDraftOf(project) })

  const handleChange = (next: IProjectOverviewDraft) => setDraft(next)

  const handleSave = () =>
    void run(() => onSave({ projectId: project.id, ...overviewSaveBodyOf({ project, draft }) }))

  const handleDelete = () => {
    if (api === undefined) return
    confirmDelete({
      name: project.name,
      onConfirm: () => {
        void api.projects.remove
          .mutate({ projectId: project.id })
          .then(() => router.replace(SESSIONS_HREF))
          .catch(() => setFailure('The project could not be deleted.'))
      },
    })
  }

  return (
    <>
      <Section title="Project" accessory={<SaveStatus status={status} />}>
        <FieldRow
          label="Name"
          hint={identity.owner === '' ? undefined : `${identity.owner} /`}
          value={draft.name}
          onChangeText={(name) => handleChange({ ...draft, name })}
          placeholder="Project name"
        />
        <FieldRow
          label="Description"
          value={draft.description}
          onChangeText={(description) => handleChange({ ...draft, description })}
          placeholder="What this project is for"
          multiline
        />
        <FieldRow
          label="Base branch"
          value={draft.baseBranch}
          onChangeText={(baseBranch) => handleChange({ ...draft, baseBranch })}
          placeholder="Repository default branch"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {dirty ? (
          <SaveFooter
            saving={status.state === ESaveState.Saving}
            onSave={handleSave}
            onDiscard={() => handleChange(overviewDraftOf(project))}
          />
        ) : null}
      </Section>
      <ProjectPhotoSection project={project} onChanged={onReload} />
      <Section title="Repository">
        <Row label="GitHub" value={project.repo ?? 'No repository connected'} mono />
        <NavRow
          label="Archived sessions"
          icon={Archive}
          onPress={() =>
            router.push(archivedHrefOf({ projectId: project.id, projectName: project.name }))
          }
        />
      </Section>
      <RecentCommitsSection
        commits={commits.commits}
        url={commits.url}
        loaded={commits.loaded}
        failed={commits.failed}
        now={now}
        onRetry={commits.reload}
      />
      <GroupChoice project={project} groups={groups} onAssigned={onReload} />
      <RepositoryFields
        projectId={project.id}
        mainRepository={project.repo}
        draft={draft}
        onDraft={handleChange}
      />
      <Section>
        <ActionRow label="Delete project" tone={EActionTone.Destructive} onPress={handleDelete} />
      </Section>
      {failure === null ? null : (
        <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
          {failure}
        </Text>
      )}
    </>
  )
}

const resourceStateOf = (load: EProjectLoad): EResourceState => {
  if (load === EProjectLoad.Ready) return EResourceState.Ready
  if (load === EProjectLoad.Failed) return EResourceState.Failed
  return EResourceState.Loading
}

export default function ProjectOverviewScreen() {
  const { api } = useAuth()
  const { projectId } = useLocalSearchParams<{ projectId: string }>()
  const { project, load, retry, save } = useProjectSettings({ api, projectId })
  const groupsData = useGroupsData({ api })
  const groups = groupsData.data?.groups ?? []

  return (
    <SettingsScroll>
      <StatusRows
        state={resourceStateOf(load)}
        onRetry={retry}
        failure="This project could not be loaded."
      />
      {project === null ? null : (
        <ProjectForm
          key={project.id}
          project={project}
          groups={groups}
          onSave={save}
          onReload={retry}
        />
      )}
    </SettingsScroll>
  )
}
