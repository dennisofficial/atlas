import { EWorktreeExit } from '../events/body'

export type WorktreeEntry = {
  path: string
  branch: string
  base?: string | undefined
  adopted?: boolean | undefined
}

export type WorktreeEntered = { enteredWorktree: WorktreeEntry }

export type WorktreeExited = {
  exitedWorktree: { path: string; action: EWorktreeExit; returnTo?: string | undefined }
}

export function enteredWorktreeOf(output: unknown): WorktreeEntry | undefined {
  if (typeof output !== 'object' || output === null) return undefined

  const entered = (output as Partial<WorktreeEntered>).enteredWorktree
  if (entered === undefined) return undefined

  const { path, branch, base, adopted } = entered
  if (typeof path !== 'string' || path.length === 0) return undefined
  if (typeof branch !== 'string' || branch.length === 0) return undefined
  if (base !== undefined && (typeof base !== 'string' || base.length === 0)) return undefined
  if (adopted !== undefined && typeof adopted !== 'boolean') return undefined

  return {
    path,
    branch,
    ...(base === undefined ? {} : { base }),
    ...(adopted === undefined ? {} : { adopted }),
  }
}

export function exitedWorktreeOf(output: unknown): WorktreeExited['exitedWorktree'] | undefined {
  if (typeof output !== 'object' || output === null) return undefined

  const exited = (output as Partial<WorktreeExited>).exitedWorktree
  if (exited === undefined) return undefined

  const { path, action, returnTo } = exited
  if (typeof path !== 'string' || path.length === 0) return undefined
  if (action !== EWorktreeExit.Keep && action !== EWorktreeExit.Remove) return undefined
  if (returnTo !== undefined && (typeof returnTo !== 'string' || returnTo.length === 0)) {
    return undefined
  }

  return { path, action, ...(returnTo === undefined ? {} : { returnTo }) }
}
