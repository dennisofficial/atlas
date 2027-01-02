import { join } from 'node:path'

import { ATLAS_ROUTINE_DIR_ENV } from '@dltech/atlas-core'
import { type DaemonGroupFactory, defineOp } from '@dltech/atlas-protocol/engine'

import type { DaemonOpsDeps } from '../deps'
import { storedRootOf } from './baseline'
import { FolderCopies } from './copy'
import { FolderSync } from './sync'

export const folderGroup =
  (deps: DaemonOpsDeps): DaemonGroupFactory =>
  () => {
    const sync = new FolderSync({ home: deps.home })
    const copies = new FolderCopies()
    const basePath = deps.env.PATH
    const exposeToShells = (root: string): void => {
      const bin = join(root, 'bin')
      deps.env[ATLAS_ROUTINE_DIR_ENV] = root
      deps.env.PATH = basePath === undefined ? bin : `${bin}:${basePath}`
    }
    const stored = storedRootOf(deps.home)
    if (stored !== undefined) exposeToShells(stored)

    return {
      name: 'folder',
      ops: [
        defineOp({
          op: 'folder.sync',
          run: async ({ op }) => {
            exposeToShells(op.root)
            return await sync.sync(op)
          },
        }),
        defineOp({
          op: 'folder.copy',
          run: async ({ op, ctx }) => await copies.copy({ op, signal: ctx.signal }),
        }),
      ],
      stop: () => sync.stop(),
    }
  }
