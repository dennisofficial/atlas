export const runExclusive = async (args: {
  guard: { current: boolean }
  run: () => Promise<unknown>
}): Promise<boolean> => {
  if (args.guard.current) return false
  args.guard.current = true
  try {
    await args.run()
  } finally {
    args.guard.current = false
  }
  return true
}

export const whileRepairing = async <T>(args: {
  setRepairing: (repairing: boolean) => void
  run: () => Promise<T>
}): Promise<T> => {
  args.setRepairing(true)
  try {
    return await args.run()
  } finally {
    args.setRepairing(false)
  }
}

export const swapAccountThenRetry = async (args: {
  activate: () => Promise<unknown>
  reload: () => void
  retry: () => Promise<boolean>
  onActivateFailed: () => void
}): Promise<boolean> => {
  try {
    await args.activate()
  } catch {
    args.onActivateFailed()
    return false
  }
  args.reload()
  return args.retry()
}

export const switchModelThenRetry = async <S>(args: {
  select: (selection: S) => Promise<boolean>
  selection: S
  retry: () => Promise<boolean>
  onSelectFailed: () => void
}): Promise<boolean> => {
  if (!(await args.select(args.selection))) {
    args.onSelectFailed()
    return false
  }
  return args.retry()
}
