import { sep } from 'node:path'

export const isPathInside = (args: { root: string; path: string }): boolean =>
  args.path === args.root || args.path.startsWith(`${args.root}${sep}`)
