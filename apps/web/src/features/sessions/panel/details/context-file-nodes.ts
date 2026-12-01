import type { FileNode } from '@dltech/atlas-ui/ai/file-tree'
import { contextTreeOf } from '@dltech/atlas-session-details'

const pathOf = (args: { directory: string; name: string }): string =>
  args.directory === '' ? args.name : `${args.directory}/${args.name}`

export const contextFileNodesOf = (args: {
  files: readonly { path: string }[]
  directory?: string
}): FileNode[] => {
  const directory = args.directory ?? ''
  return contextTreeOf({ files: args.files, directory }).map((entry) => {
    const path = pathOf({ directory, name: entry.name })
    return entry.isDirectory
      ? {
          name: entry.name,
          path,
          children: contextFileNodesOf({ files: args.files, directory: path }),
        }
      : { name: entry.name, path }
  })
}
