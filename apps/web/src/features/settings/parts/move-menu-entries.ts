import type { LibraryMenuAction, LibraryMenuEntry } from './library-row-menu'

type MoveBranch<TTarget> = { readonly label: string; readonly targets: readonly TTarget[] }

export function moveMenuEntriesOf<TTarget extends { readonly name: string }>({
  branches,
  onSelect,
}: {
  branches: readonly MoveBranch<TTarget>[]
  onSelect: (target: TTarget) => void
}): LibraryMenuEntry[] {
  if (branches.length === 0) return []
  const targetEntryOf = (target: TTarget): LibraryMenuAction => ({
    label: target.name,
    onSelect: () => onSelect(target),
  })
  const branchEntryOf = (branch: MoveBranch<TTarget>): LibraryMenuEntry => {
    const [only] = branch.targets
    if (branch.label === 'Personal' && only !== undefined) return targetEntryOf(only)
    return { label: branch.label, items: branch.targets.map(targetEntryOf) }
  }
  return [{ label: 'Move to', items: branches.map(branchEntryOf) }]
}
