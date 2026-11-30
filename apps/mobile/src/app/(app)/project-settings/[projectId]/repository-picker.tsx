import { repositoryPickerChoices } from '@dltech/atlas-client/settings'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { useAuth } from '../../../../auth/auth-provider'
import { EResourceState } from '../../../../settings/api-resource-state'
import { NoteRow } from '../../../../settings/note-row'
import { PickerRow, PickerSearchField } from '../../../../settings/picker-parts'
import { Section, StatusRows } from '../../../../settings/settings-parts'
import { SettingsScroll } from '../../../../settings/settings-scroll'
import { useApiResource } from '../../../../settings/use-api-resource'

export default function RepositoryPickerScreen() {
  const { api } = useAuth()
  const { projectId, index, current, taken } = useLocalSearchParams<{
    projectId: string
    index: string
    current?: string
    taken?: string
  }>()
  const [query, setQuery] = useState('')
  const { data, state, reload } = useApiResource({
    load: async () => {
      if (api === undefined) return null
      const connection = await api.github.get.query()
      return connection.connected ? api.githubRepos.list.query() : null
    },
    deps: [api],
  })
  const choices = repositoryPickerChoices({
    repos: data ?? [],
    query,
    taken: taken?.split(',') ?? [],
  })
  const handleSearch = (event: { nativeEvent: { text: string } }) =>
    setQuery(event.nativeEvent.text)
  const handleCancelSearch = () => setQuery('')
  const handleSelect = (repository: string) =>
    router.dismissTo({
      pathname: '/project-settings/[projectId]/overview',
      params: { projectId, pickedIndex: index, pickedRepository: repository },
    })

  const emptyText =
    query.trim() !== ''
      ? 'No repositories match. Try another search or paste a GitHub URL.'
      : data === null
        ? 'Connect GitHub in Integrations, or paste a GitHub URL to choose a repository.'
        : 'No repositories available. Repositories already in this project are not shown.'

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
        state={state}
        onRetry={reload}
        failure="GitHub repositories could not be loaded."
      />
      {state === EResourceState.Ready ? (
        <Section
          title="Repositories"
          description="Clone one next to the main repository. Save the project to keep this change."
        >
          {choices.length === 0 ? (
            <NoteRow text={emptyText} />
          ) : (
            choices.map((repository) => (
              <PickerRow
                key={repository}
                label={repository}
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
