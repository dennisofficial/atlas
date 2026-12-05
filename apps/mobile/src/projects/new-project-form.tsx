import {
  BAD_ADDITIONAL_REPOS_MESSAGE,
  canAddAdditionalRepository,
  defaultBranchOf,
  draftAdditionalReposOf,
  EProjectSource,
  PROJECT_NAME_ERROR_MESSAGES,
  projectNameErrorOf,
  projectNameOf,
  projectSecretsErrorOf,
  visibleProjectNameError,
} from '@dltech/atlas-client/settings'
import { router } from 'expo-router'
import { Fragment } from 'react'

import { FieldRow } from '../settings/field-row'
import { FormMessage } from '../settings/form-message'
import { ActionRow, EActionTone, NavRow, Section, StatusRows } from '../settings/settings-parts'
import { EResourceState } from '../settings/api-resource-state'
import { SelectRows } from '../settings/select-rows'
import { NewProjectRepositorySection } from './new-project-repository-section'
import {
  BRANCH_PICKER_ROUTE,
  branchValueOf,
  maskedValueOf,
  PASTE_ENV_ROUTE,
  repositoryPickerRouteOf,
  secretEditorRouteOf,
  withoutItemAt,
} from './new-project-flow'
import { useNewProject } from './new-project-provider'

const SOURCE_OPTIONS = [
  {
    value: EProjectSource.Existing,
    label: 'Existing repository',
    detail: 'Pick one of your GitHub repositories, or paste its URL.',
  },
  {
    value: EProjectSource.NoRepo,
    label: 'No repository',
    detail: 'Start with an empty workspace. Add a repository later.',
  },
]

const sourceOf = (value: string): EProjectSource =>
  value === EProjectSource.NoRepo ? EProjectSource.NoRepo : EProjectSource.Existing

export const NewProjectForm = ({ locked }: { locked: boolean }) => {
  const { draft, patch, projects, projectsState, reloadProjects, github } = useNewProject()
  const name = projectNameOf(draft)
  const nameError = visibleProjectNameError({
    error: projectNameErrorOf({ name, projects }),
    touched: draft.nameTouched,
  })
  const secretsError = projectSecretsErrorOf(draft.secrets)
  const reposValid = draftAdditionalReposOf(draft) !== null
  const defaultBranch =
    draft.repo === null ? null : defaultBranchOf({ repos: github.repos ?? [], repo: draft.repo })
  const repositories = draft.additionalRepos
  const open = (route: Parameters<typeof router.push>[0]) => {
    if (!locked) router.push(route)
  }

  const handleSource = (value: string) => {
    if (!locked) patch({ source: sourceOf(value) })
  }
  const handleName = (next: string) => patch({ name: next, nameTouched: true })
  const handleDescription = (next: string) => patch({ description: next })
  const handleRemoveRepository = (index: number) => {
    if (!locked) patch({ additionalRepos: withoutItemAt({ items: repositories, index }) })
  }

  return (
    <>
      <Section title="Source">
        <SelectRows
          label="Source"
          value={draft.source}
          options={SOURCE_OPTIONS}
          onChange={handleSource}
        />
      </Section>
      {draft.source === EProjectSource.Existing ? (
        <NewProjectRepositorySection
          locked={locked}
          onPickRepository={() => open(repositoryPickerRouteOf())}
        >
          {draft.repo === null ? null : (
            <NavRow
              label="Branch"
              value={branchValueOf({ branch: draft.branch, defaultBranch })}
              onPress={() => open(BRANCH_PICKER_ROUTE)}
            />
          )}
        </NewProjectRepositorySection>
      ) : null}
      <Section title="Details" description="You can change all of this later in project settings.">
        <FieldRow
          label="Name"
          placeholder="my-project"
          value={name}
          onChangeText={handleName}
          editable={!locked}
          autoCapitalize="none"
          autoCorrect={false}
          error={nameError === null ? undefined : PROJECT_NAME_ERROR_MESSAGES[nameError]}
        />
        <FieldRow
          label="Description"
          placeholder="Optional"
          value={draft.description}
          onChangeText={handleDescription}
          editable={!locked}
        />
      </Section>
      {projectsState === EResourceState.Failed && !locked ? (
        <StatusRows
          state={projectsState}
          onRetry={reloadProjects}
          failure="Your projects could not be loaded, so the name cannot be checked."
        />
      ) : null}
      {draft.source === EProjectSource.Existing && draft.repo !== null ? (
        <Section
          title="Additional repositories (optional)"
          description={`Cloned next to ${draft.repo}, for threads that span repos.`}
        >
          {repositories.map((repository, index) => (
            <Fragment key={`additional-${String(index)}`}>
              <NavRow
                label={`Additional repository ${String(index + 1)}`}
                value={repository}
                onPress={() => open(repositoryPickerRouteOf(index))}
              />
              <ActionRow
                label="Remove repository"
                tone={EActionTone.Destructive}
                onPress={() => handleRemoveRepository(index)}
              />
            </Fragment>
          ))}
          {canAddAdditionalRepository({ repositories }) ? (
            <ActionRow
              label="Add repository"
              onPress={() => open(repositoryPickerRouteOf(repositories.length))}
            />
          ) : null}
        </Section>
      ) : null}
      {reposValid ? null : <FormMessage error text={BAD_ADDITIONAL_REPOS_MESSAGE} />}
      <Section
        title="Secrets & env vars (optional)"
        description="Encrypted values available to threads in this project."
      >
        {draft.secrets.map((pair, index) => (
          <NavRow
            key={`secret-${String(index)}`}
            label={pair.name || 'Unnamed value'}
            value={maskedValueOf(pair.value)}
            onPress={() => open(secretEditorRouteOf(index))}
          />
        ))}
        <ActionRow label="Add value" onPress={() => open(secretEditorRouteOf())} />
        <ActionRow label="Paste .env" onPress={() => open(PASTE_ENV_ROUTE)} />
      </Section>
      {secretsError === null ? null : <FormMessage error text={secretsError} />}
    </>
  )
}
