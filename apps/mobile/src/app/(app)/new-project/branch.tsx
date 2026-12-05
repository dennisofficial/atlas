import { branchChoices, defaultBranchOf } from '@dltech/atlas-client/settings'
import { router } from 'expo-router'

import { useAuth } from '../../../auth/auth-provider'
import { defaultBranchLabelOf } from '../../../projects/new-project-flow'
import { useNewProject } from '../../../projects/new-project-provider'
import { EResourceState } from '../../../settings/api-resource-state'
import { PickerRow } from '../../../settings/picker-parts'
import { Section, StatusRows } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'
import { useApiResource } from '../../../settings/use-api-resource'

export default function NewProjectBranchScreen() {
  const { api } = useAuth()
  const { draft, patch, github } = useNewProject()
  const repo = draft.repo ?? ''
  const [owner = '', name = ''] = repo.split('/')
  const { data, state, reload } = useApiResource({
    load: async () =>
      api === undefined || owner === '' || name === ''
        ? []
        : api.githubRepos.branches.query({ owner, repo: name }),
    deps: [api, owner, name],
  })
  const defaultBranch = defaultBranchOf({ repos: github.repos ?? [], repo })
  const branches = branchChoices({ branches: data ?? [], defaultBranch })

  const handleSelect = (branch: string | null) => {
    patch({ branch })
    router.back()
  }

  return (
    <SettingsScroll>
      <Section title="Branch" description="Threads start from this branch unless you pick another.">
        <PickerRow
          label={defaultBranchLabelOf(defaultBranch)}
          selected={draft.branch === null}
          onPress={() => handleSelect(null)}
        />
        {branches.map((branch) => (
          <PickerRow
            key={branch}
            label={branch}
            mono
            middleEllipsis
            selected={draft.branch === branch}
            onPress={() => handleSelect(branch)}
          />
        ))}
      </Section>
      {state === EResourceState.Ready ? null : (
        <StatusRows state={state} onRetry={reload} failure="Branches could not be loaded." />
      )}
    </SettingsScroll>
  )
}
