import { existsSync } from 'node:fs'
import { realpath } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'

const insideOf = (root: string, target: string): boolean =>
  target === root || target.startsWith(`${root}${sep}`)

const nearestExisting = (target: string): string => {
  let probe = target
  while (!existsSync(probe)) {
    const parent = dirname(probe)
    if (parent === probe) return probe
    probe = parent
  }
  return probe
}

export class PathOutsideRootError extends Error {
  constructor(path: string, root: string) {
    super(`path "${path}" resolves outside the root "${root}"`)
    this.name = 'PathOutsideRootError'
  }
}

/** Resolve `path` inside `root`, refusing an absolute path, a `..` escape or a symlink that leaves the root. */
export const resolveInside = async ({
  root,
  path,
}: {
  root: string
  path: string
}): Promise<string> => {
  const absoluteRoot = resolve(root)
  if (isAbsolute(path)) throw new PathOutsideRootError(path, absoluteRoot)

  const target = resolve(absoluteRoot, path)
  if (!insideOf(absoluteRoot, target)) throw new PathOutsideRootError(path, absoluteRoot)

  const realRoot = await realpath(absoluteRoot)
  const realProbe = await realpath(nearestExisting(target))
  if (!insideOf(realRoot, realProbe)) throw new PathOutsideRootError(path, absoluteRoot)

  return target
}

export const displayPath = ({ root, path }: { root: string; path: string }): string =>
  relative(resolve(root), path).split(sep).join('/')
