import { join } from 'node:path'

import { SPEC_FILE_NAME } from '@dltech/atlas-artifacts'
import { WORKSPACES_PATH } from '@dltech/atlas-core'

export const ARTIFACTS_DIRECTORY = 'artifacts'

const underPath = (args: { directory: string; path: string }): boolean =>
  args.path === args.directory || args.path.startsWith(`${args.directory}/`)

export const homeOf = (args: {
  projectDirectory: string
  homeDirectory?: string | undefined
}): string => args.homeDirectory ?? args.projectDirectory

export const artifactsRootOf = (args: {
  projectDirectory: string
  homeDirectory: string
}): string =>
  underPath({ directory: WORKSPACES_PATH, path: args.projectDirectory })
    ? join(WORKSPACES_PATH, ARTIFACTS_DIRECTORY)
    : join(args.homeDirectory, ARTIFACTS_DIRECTORY)

export const artifactFolderOf = (args: { root: string; name: string }): string =>
  join(args.root, args.name)

export const specPathOf = (folder: string): string => join(folder, SPEC_FILE_NAME)
