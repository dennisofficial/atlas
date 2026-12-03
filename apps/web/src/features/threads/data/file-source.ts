import type { FileContent } from '@dltech/atlas-protocol'
import type { EFilesRoot } from '@dltech/atlas-protocol'
import type { SearchWorkspaceFilesReply } from '@dltech/atlas-wire/web'

import { api, cloudCall } from '@/lib/api-client'

import { CloudApiError } from '@/lib/cloud-api'
import { POD_PARKED_MESSAGE } from '@dltech/atlas-protocol'
import type { TreeEntry } from './file-tree-source'

export type FileSource = {
  browse(args: { directory: string }): Promise<TreeEntry[]>
  search(args: { query: string }): Promise<SearchWorkspaceFilesReply>
  read(args: { path: string }): Promise<FileContent>
}

const checkoutScope = (checkoutId: string | undefined) =>
  checkoutId === undefined ? {} : { checkoutId }

const rootScope = (root: EFilesRoot | undefined) => (root === undefined ? {} : { root })

export const fileSource = (args: {
  sessionId: string
  checkoutId?: string | undefined
  root?: EFilesRoot | undefined
}): FileSource => ({
  browse: async (input) =>
    (
      await cloudCall(
        api.files.tree.query({
          sessionId: args.sessionId,
          ...checkoutScope(args.checkoutId),
          ...rootScope(args.root),
          directory: input.directory,
        }),
      )
    ).entries,
  search: (input) =>
    cloudCall(
      api.files.search.query({
        sessionId: args.sessionId,
        ...checkoutScope(args.checkoutId),
        query: input.query,
      }),
    ),
  read: async (input) =>
    (
      await cloudCall(
        api.files.read.query({
          sessionId: args.sessionId,
          ...checkoutScope(args.checkoutId),
          ...rootScope(args.root),
          path: input.path,
        }),
      )
    ).file,
})

export const isPodParked = (failure: unknown): boolean =>
  failure instanceof CloudApiError && failure.message === POD_PARKED_MESSAGE
