import type { FileSnapshot } from '@dltech/atlas-client/transcript'
import { newestOf, newestPerRootOf, type FileLinkCheckoutRoot } from '../links/file-link-press'
import { type SessionFileLinkTarget, sessionFileLinkTargetOf } from '@dltech/atlas-core'

export type TSnapshotFileHref = {
  pathname: '/session-file'
  params: {
    id: string
    title: string
    snapshot: string
    name: string
    source?: string | undefined
  }
}

export const snapshotFileHrefOf = (args: {
  sessionId: string
  snapshot: FileSnapshot
}): TSnapshotFileHref => ({
  pathname: '/session-file',
  params: {
    id: args.sessionId,
    title: args.snapshot.name,
    snapshot: args.snapshot.uploadId,
    name: args.snapshot.name,
    ...(args.snapshot.source === undefined ? {} : { source: args.snapshot.source }),
  },
})

export const latestFileTargetOf = (args: {
  source: string | undefined
  sessionId: string
  checkouts: readonly FileLinkCheckoutRoot[]
}): SessionFileLinkTarget | undefined => {
  if (args.source === undefined) return undefined
  const options = newestPerRootOf(args.checkouts)
  return sessionFileLinkTargetOf({
    href: args.source,
    sessionId: args.sessionId,
    options,
    selectedId: newestOf(options)?.id,
  })
}
