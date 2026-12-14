import type { RoutineGroup } from './routine-groups'

const holds = ({ text, needle }: { text: string; needle: string }): boolean =>
  text.toLowerCase().includes(needle)

export const searchRoutineGroupsOf = ({
  groups,
  query,
}: {
  groups: readonly RoutineGroup[]
  query: string
}): readonly RoutineGroup[] => {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return groups
  const matched: RoutineGroup[] = []
  for (const group of groups) {
    if (holds({ text: group.name, needle })) {
      matched.push(group)
      continue
    }
    const routines = group.routines.filter((routine) => holds({ text: routine.name, needle }))
    if (routines.length > 0) matched.push({ ...group, routines })
  }
  return matched
}
