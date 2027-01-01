import type { FactorySetupDraft } from './factory-setup'

export const rebasedFactoryDraftOf = ({
  fresh,
  edited,
}: {
  fresh: FactorySetupDraft
  edited: FactorySetupDraft | null
}): FactorySetupDraft => {
  if (edited === null) return fresh
  const chosen = new Map(edited.repositories.map(({ repo, policy }) => [repo, policy]))
  return {
    ...edited,
    repositories: fresh.repositories.map(({ repo, policy }) => ({
      repo,
      policy: chosen.get(repo) ?? policy,
    })),
  }
}
