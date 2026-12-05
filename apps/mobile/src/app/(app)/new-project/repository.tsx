import { draftRepositoryPatchOf, repositoryPickerChoices } from '@dltech/atlas-client/settings'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import {
  indexParamOf,
  repositoryDetailOf,
  takenRepositoriesOf,
  withItemAt,
} from '../../../projects/new-project-flow'
import { useNewProject } from '../../../projects/new-project-provider'
import { EResourceState } from '../../../settings/api-resource-state'
import { NoteRow } from '../../../settings/note-row'
import { PickerRow, PickerSearchField } from '../../../settings/picker-parts'
import { Section, StatusRows } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'

export default function NewProjectRepositoryScreen() {
  const { draft, patch, github } = useNewProject()
  const params = useLocalSearchParams<{ mode?: string; index?: string }>()
  const index = params.mode === 'additional' ? indexParamOf(params.index) : null
  const current = index === null ? draft.repo : (draft.additionalRepos[index] ?? null)
  const [query, setQuery] = useState('')
  const choices = repositoryPickerChoices({
    repos: github.repos ?? [],
    query,
    taken: takenRepositoriesOf({ draft, index }),
  })

  const handleSearch = (event: { nativeEvent: { text: string } }) =>
    setQuery(event.nativeEvent.text)
  const handleCancelSearch = () => setQuery('')
  const handleSelect = (repository: string) => {
    if (index === null) patch(draftRepositoryPatchOf(repository))
    else
      patch({
        additionalRepos: withItemAt({ items: draft.additionalRepos, index, item: repository }),
      })
    router.back()
  }

  const emptyText =
    query.trim() !== ''
      ? 'No repositories match. Try another search or paste a GitHub URL.'
      : github.repos === null
        ? 'Connect GitHub to list your repositories, or paste a GitHub URL.'
        : 'No repositories available.'

  return (
    <SettingsScroll>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placement: 'integratedButton',
            placeholder: 'Search repositories',
            onChangeText: handleSearch,
            onCancelButtonPress: handleCancelSearch,
          },
        }}
      />
      <PickerSearchField
        value={query}
        placeholder="Search repositories or paste a GitHub URL"
        onChange={setQuery}
      />
      <StatusRows
        state={github.state}
        onRetry={github.reload}
        failure="GitHub repositories could not be loaded."
      />
      {github.state === EResourceState.Ready ? (
        <Section
          title="Repositories"
          description={
            index === null
              ? 'Threads in this project clone it.'
              : 'Clone one next to the main repository.'
          }
        >
          {choices.length === 0 ? (
            <NoteRow text={emptyText} />
          ) : (
            choices.map((repository) => (
              <PickerRow
                key={repository}
                label={repository}
                detail={repositoryDetailOf({ repos: github.repos ?? [], repository })}
                mono
                selected={repository === current}
                onPress={() => handleSelect(repository)}
              />
            ))
          )}
        </Section>
      ) : null}
    </SettingsScroll>
  )
}
