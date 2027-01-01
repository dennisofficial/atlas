export type TBacklogChangedListener = (projectId: string | undefined) => void

const listeners = new Set<TBacklogChangedListener>()

export const notifyBacklogChanged: TBacklogChangedListener = (projectId) => {
  for (const listener of [...listeners]) listener(projectId)
}

export const subscribeBacklogChanged = (listener: TBacklogChangedListener): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const affectsBacklog = (args: {
  changed: string | undefined
  watched: string | undefined
}): boolean =>
  args.changed === undefined || args.watched === undefined || args.changed === args.watched
