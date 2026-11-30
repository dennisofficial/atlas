import {
  canAddAdditionalRepository,
  removeAdditionalRepository,
  type IProjectOverviewDraft,
} from '@dltech/atlas-client/settings'
import type { Project, ProjectGroup } from '@dltech/atlas-wire/web'
import { router } from 'expo-router'
import { Fragment } from 'react'

import { useAuth } from '../auth/auth-provider'
import { assignProjectGroup } from '../groups/use-groups'
import { ChoiceRow } from '../settings/choice-row'
import { ActionRow, EActionTone, NavRow, Section } from '../settings/settings-parts'

const NO_GROUP = 'none'
const GROUP_DESCRIPTION =
  'Projects in a group inherit its secrets, files, settings, skills and MCP servers.'

export const GroupChoice = ({
  project,
  groups,
  onAssigned,
}: {
  project: Project
  groups: readonly ProjectGroup[]
  onAssigned: () => void
}) => {
  const { api } = useAuth()
  const options = [
    { value: NO_GROUP, label: 'No group' },
    ...groups.map((group) => ({ value: group.id, label: group.name })),
  ]

  const handleChange = async (next: string) => {
    if (api === undefined || next === (project.groupId ?? NO_GROUP)) return
    await assignProjectGroup({
      api,
      projectId: project.id,
      groupId: next === NO_GROUP ? null : next,
    })
    onAssigned()
  }

  return (
    <Section title="Group" description={GROUP_DESCRIPTION}>
      <ChoiceRow
        label="Group"
        value={project.groupId ?? NO_GROUP}
        options={options}
        onChange={(next) => void handleChange(next)}
      />
    </Section>
  )
}

export const RepositoryFields = ({
  draft,
  projectId,
  mainRepository,
  onDraft,
}: {
  draft: IProjectOverviewDraft
  projectId: string
  mainRepository: string | null
  onDraft: (next: IProjectOverviewDraft) => void
}) => {
  const repositories = draft.additionalRepositories

  const handleRemove = (index: number) =>
    onDraft({
      ...draft,
      additionalRepositories: removeAdditionalRepository({ repositories, index }),
    })
  const handlePick = (index: number) =>
    router.push({
      pathname: '/project-settings/[projectId]/repository-picker',
      params: {
        projectId,
        index: String(index),
        current: repositories[index] ?? '',
        taken: [
          ...(mainRepository === null ? [] : [mainRepository]),
          ...repositories.filter((_, position) => position !== index),
        ].join(','),
      },
    })

  return (
    <Section title="Additional repositories">
      {repositories.map((repository, index) => (
        <Fragment key={`additional-${String(index)}`}>
          <NavRow
            label={`Additional repository ${String(index + 1)}`}
            value={repository}
            onPress={() => handlePick(index)}
          />
          <ActionRow
            label="Remove repository"
            tone={EActionTone.Destructive}
            onPress={() => handleRemove(index)}
          />
        </Fragment>
      ))}
      {canAddAdditionalRepository({ repositories }) ? (
        <ActionRow label="Add repository" onPress={() => handlePick(repositories.length)} />
      ) : null}
    </Section>
  )
}
