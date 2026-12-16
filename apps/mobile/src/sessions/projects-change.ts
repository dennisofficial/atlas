type TProjectsChangedListener = () => void

const listeners = new Set<TProjectsChangedListener>()

export const notifyProjectsChanged = (): void => {
  for (const listener of [...listeners]) listener()
}

export const subscribeProjectsChanged = (listener: TProjectsChangedListener): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
