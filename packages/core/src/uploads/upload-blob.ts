import type { SaidUpload } from '../attachments/legacy-said'

export const UPLOADS_BLOB_PREFIX = 'composer-uploads/'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const UNSAFE_NAME_CHARACTER = /[\\/\u0000-\u001f\u007f]/

export const uploadBlobPrefixOf = (userId: string): string => `${UPLOADS_BLOB_PREFIX}${userId}/`

// @vercel/blob 2.8 decodes the delegation with atob (Latin-1), so non-ASCII paths fail scope matching (#3669).
const asciiPathSegment = (name: string): string => name.replace(/[^\x20-\x7e]/gu, '_')

export const uploadBlobPathnameOf = (args: {
  userId: string
  uploadId: string
  name: string
}): string => `${uploadBlobPrefixOf(args.userId)}${args.uploadId}/${asciiPathSegment(args.name)}`

/** A name that can be a file's own, with no directory in it and nothing a path would obey. */
export const isSafeFileName = (name: string): boolean =>
  name.length > 0 && name !== '.' && name !== '..' && !UNSAFE_NAME_CHARACTER.test(name)

export const isOwnedUpload = (args: {
  upload: Pick<SaidUpload, 'uploadId' | 'pathname' | 'name'>
  userId: string
}): boolean =>
  UUID.test(args.upload.uploadId) &&
  isSafeFileName(args.upload.name) &&
  args.upload.pathname ===
    uploadBlobPathnameOf({
      userId: args.userId,
      uploadId: args.upload.uploadId,
      name: args.upload.name,
    })
