export enum EMoveAction {
  Up = 'move-up',
  Down = 'move-down',
}

export const moveActionsOf = (args: {
  index: number
  count: number
}): { name: EMoveAction; label: string }[] => [
  ...(args.index > 0 ? [{ name: EMoveAction.Up, label: 'Move up' }] : []),
  ...(args.index < args.count - 1 ? [{ name: EMoveAction.Down, label: 'Move down' }] : []),
]

export const moveTargetOf = (args: {
  index: number
  count: number
  action: string
}): number | undefined => {
  const taken = moveActionsOf(args).find(({ name }) => name === args.action)
  if (taken === undefined) return undefined
  return taken.name === EMoveAction.Up ? args.index - 1 : args.index + 1
}
