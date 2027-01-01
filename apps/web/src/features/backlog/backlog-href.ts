export const BACKLOG_ITEM_PARAM = 'item'
export const BACKLOG_ROUTINE_PARAM = 'routine'

export const backlogHrefOf = (args: {
  projectId: string
  number?: number | null | undefined
  routine?: string | null | undefined
}): string => {
  const params = new URLSearchParams()
  if (args.routine) params.set(BACKLOG_ROUTINE_PARAM, args.routine)
  if (args.number) params.set(BACKLOG_ITEM_PARAM, String(args.number))
  const query = params.toString()
  const path = `/projects/${encodeURIComponent(args.projectId)}/backlog`
  return query === '' ? path : `${path}?${query}`
}

export const backlogNumberOf = (value: string | null): number | null => {
  const number = Number(value)
  return Number.isSafeInteger(number) && number > 0 ? number : null
}
