export function moveProjectId(args: {
  ids: readonly string[]
  projectId: string
  beforeProjectId: string | null
}): string[] {
  if (args.projectId === args.beforeProjectId) return [...args.ids]
  const rest = args.ids.filter((id) => id !== args.projectId)
  if (rest.length === args.ids.length) return [...args.ids]
  const at = args.beforeProjectId === null ? -1 : rest.indexOf(args.beforeProjectId)
  if (at === -1) return [...rest, args.projectId]
  return [...rest.slice(0, at), args.projectId, ...rest.slice(at)]
}
