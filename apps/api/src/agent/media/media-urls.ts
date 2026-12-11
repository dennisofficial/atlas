import {
  EUploadState,
  isOwnedUpload,
  type MediaUrlLookup,
  type MediaUrlResolver,
} from '@dltech/atlas-core'

import type { MediaSource } from '@dltech/atlas-model-runtime'

export { mediaHashesOf } from '@dltech/atlas-model-runtime'
export type { MediaSource } from '@dltech/atlas-model-runtime'

import type { MediaSigner } from './media-signer'

export const signerUrls = (args: { signer: MediaSigner; userId: string }): MediaSource => ({
  async urlsFor(hashes) {
    if (hashes.length === 0) return new Map()
    await args.signer.ready()
    const entries = await Promise.all(
      hashes.map(
        async (hash) => [hash, await args.signer.urlOf({ userId: args.userId, hash })] as const,
      ),
    )
    return new Map(entries)
  },
  async bytesFor(hashes) {
    const entries = await Promise.all(
      hashes.map(
        async (hash) => [hash, await args.signer.bytesOf({ userId: args.userId, hash })] as const,
      ),
    )
    return new Map(entries.filter((entry): entry is readonly [string, string] => entry[1] !== null))
  },
  async missingOf(hashes) {
    const present = await Promise.all(
      hashes.map((hash) => args.signer.exists({ userId: args.userId, hash })),
    )
    return hashes.filter((_, index) => present[index] === false)
  },
})

const fileIdOf = (args: MediaUrlLookup): string =>
  'hash' in args.ref ? args.ref.hash : args.ref.uploadId

const refuseMissing = (args: MediaUrlLookup): void => {
  if (args.placements?.get(fileIdOf(args))?.state !== EUploadState.Missing) return
  throw new Error(`${fileIdOf(args)} is no longer available`)
}

export const signerAttachmentUrls = (args: {
  signer: MediaSigner
  userId: string
}): MediaUrlResolver => ({
  async urlOf(lookup) {
    await args.signer.ready()
    const { ref } = lookup
    refuseMissing(lookup)
    if ('hash' in ref) return args.signer.urlOf({ userId: args.userId, hash: ref.hash })
    if (!isOwnedUpload({ upload: ref, userId: args.userId })) {
      throw new Error(`upload ${ref.uploadId} is not owned by this user`)
    }
    return args.signer.urlOfPathname({ pathname: ref.pathname })
  },
})

export const attachmentUrlBinding = (args: {
  signer: MediaSigner | undefined
  userId: string
}): { mediaUrls?: MediaUrlResolver } =>
  args.signer === undefined
    ? {}
    : { mediaUrls: signerAttachmentUrls({ signer: args.signer, userId: args.userId }) }
