import { attachmentSourceOf } from '@dltech/atlas-client/transcript'
import { type Attachment, isImage } from '@dltech/atlas-core'
import { markdownImagesOf } from '@dltech/atlas-ui-native/markdown-images'

import { isRemoteImageSource } from '../components/markdown-image-frame'
import { EMessageAuthor, ERowKind, type MessageRow, type ThreadRow } from '../row-types'

export enum EGallerySource {
  Ready = 'ready',
  Media = 'media',
  Upload = 'upload',
}

export type GallerySource =
  | { kind: EGallerySource.Ready; uri: string }
  | { kind: EGallerySource.Media; hash: string }
  | { kind: EGallerySource.Upload; pathname: string }

export type GalleryPhoto = {
  id: string
  rowId: string
  name: string
  source: GallerySource
  mediaType?: string | undefined
  size?: number | undefined
  width?: number | undefined
  height?: number | undefined
}

export const attachmentImageKeyOf = (attachmentId: string): string => `attachment:${attachmentId}`

export const markdownImageKeyOf = (args: { rowId: string; source: string }): string =>
  `${args.rowId}:markdown:${args.source}`

const attachmentSourceViewOf = (attachment: Attachment): GallerySource | undefined => {
  const source = attachmentSourceOf(attachment)
  if (source.kind === 'ready') return { kind: EGallerySource.Ready, uri: source.uri }
  if (source.kind === 'upload') return { kind: EGallerySource.Upload, pathname: source.pathname }
  if (source.kind === 'media' && source.hash !== '')
    return { kind: EGallerySource.Media, hash: source.hash }
  return undefined
}

const attachmentPhotoOf = (args: {
  rowId: string
  attachment: Attachment
}): GalleryPhoto | undefined => {
  if (!isImage(args.attachment)) return undefined
  const source = attachmentSourceViewOf(args.attachment)
  if (source === undefined) return undefined
  return {
    id: attachmentImageKeyOf(args.attachment.id),
    rowId: args.rowId,
    name: args.attachment.name,
    source,
    mediaType: args.attachment.mediaType,
    size: args.attachment.size,
    width: args.attachment.image?.width,
    height: args.attachment.image?.height,
  }
}

const markdownPhotosOf = (row: MessageRow): GalleryPhoto[] => {
  const referenced = new Map(
    row.attachments
      .filter((attachment) => attachment.reference === true && attachment.source !== undefined)
      .map((attachment) => [attachment.source, attachment]),
  )
  return markdownImagesOf(row.text).flatMap(({ source, alt }): GalleryPhoto[] => {
    const attachment = referenced.get(source)
    if (attachment !== undefined) {
      const photo = attachmentPhotoOf({ rowId: row.id, attachment })
      return photo === undefined ? [] : [photo]
    }
    if (!isRemoteImageSource(source)) return []
    return [
      {
        id: markdownImageKeyOf({ rowId: row.id, source }),
        rowId: row.id,
        name: alt.trim() === '' ? 'Image' : alt,
        source: { kind: EGallerySource.Ready, uri: source },
      },
    ]
  })
}

const attachmentPhotosOf = (args: {
  rowId: string
  attachments: readonly Attachment[]
}): GalleryPhoto[] =>
  args.attachments.flatMap((attachment) => {
    const photo = attachmentPhotoOf({ rowId: args.rowId, attachment })
    return photo === undefined ? [] : [photo]
  })

const messagePhotosOf = (row: MessageRow): GalleryPhoto[] => {
  const markdown = markdownPhotosOf(row)
  const attachments = attachmentPhotosOf({ rowId: row.id, attachments: row.attachments })
  return row.author === EMessageAuthor.Atlas
    ? [...markdown, ...attachments]
    : [...attachments, ...markdown]
}

const rowPhotosOf = (row: ThreadRow): GalleryPhoto[] => {
  if (row.kind === ERowKind.Message) return messagePhotosOf(row)
  if (row.kind === ERowKind.Notice)
    return attachmentPhotosOf({ rowId: row.id, attachments: row.attachments ?? [] })
  if (row.kind !== ERowKind.Images) return []
  return row.images.map((image) => ({
    id: image.id,
    rowId: row.id,
    name: image.alt,
    source: { kind: EGallerySource.Media, hash: image.hash },
    mediaType: image.mediaType,
    size: image.size,
    width: image.width,
    height: image.height,
  }))
}

export const galleryOf = (rows: readonly ThreadRow[]): GalleryPhoto[] => {
  const seen = new Set<string>()
  return rows.flatMap(rowPhotosOf).filter((photo) => {
    if (seen.has(photo.id)) return false
    seen.add(photo.id)
    return true
  })
}

export const galleryCounterOf = (args: { index: number; count: number }): string | undefined =>
  args.count <= 1 ? undefined : `${args.index + 1} of ${args.count}`

export const pageIndexOf = (args: { offset: number; width: number; count: number }): number => {
  if (args.width <= 0 || args.count <= 0) return 0
  const page = Math.round(args.offset / args.width)
  return Math.min(Math.max(page, 0), args.count - 1)
}
