import { attachmentIsImage, type ToolPicture } from '@dltech/atlas-client/transcript'
import { type Attachment, captureSourceOf, ECaptureKind, isTeammateType } from '@dltech/atlas-core'

import { markdownImagesOf, type MarkdownImage } from './markdown-images'
import {
  ESegmentKind,
  ETurnKind,
  type AgentTurn,
  type Segment,
  type Turn,
} from './transcript-turns'
import { turnFoldsOf, type TurnFold } from './turn-fold'

export enum EGallerySource {
  Picture = 'picture',
  Attachment = 'attachment',
  Context = 'context',
}

export type GallerySource =
  | { kind: EGallerySource.Picture; picture: ToolPicture }
  | { kind: EGallerySource.Attachment; attachment: Attachment }
  | { kind: EGallerySource.Context; path: string }

export type GalleryEntry = {
  key: string
  id: string
  turnId: string
  alt: string
  path?: string | undefined
  source: GallerySource
  folded: boolean
}

type Found = Omit<GalleryEntry, 'key' | 'turnId' | 'folded'> & { folded?: boolean }

const NO_ATTACHMENTS: readonly Attachment[] = Object.freeze([])

export const galleryKeyOf = (args: { turnId: string; id: string }): string =>
  `${args.turnId}\n${args.id}`

const isLocalPath = (destination: string): boolean =>
  captureSourceOf({ kind: ECaptureKind.Image, destination, ordinal: 0 })?.path !== undefined

const attachmentImageOf = (attachment: Attachment): Found => ({
  id: attachment.id,
  alt: attachment.name,
  ...(attachment.source === undefined ? {} : { path: attachment.source }),
  source: { kind: EGallerySource.Attachment, attachment },
})

const attachmentImagesOf = (attachments: readonly Attachment[]): Found[] =>
  attachments.filter(attachmentIsImage).map(attachmentImageOf)

const inlineImageOf = (args: {
  image: MarkdownImage
  attachments: readonly Attachment[]
}): Found[] => {
  const { image, attachments } = args
  const captured = attachments.find((attachment) => attachment.source === image.path)
  if (captured !== undefined) {
    if (!attachmentIsImage(captured)) return []
    return [
      {
        ...attachmentImageOf(captured),
        alt: image.alt || captured.name || image.path,
        path: image.path,
      },
    ]
  }
  if (!isLocalPath(image.path)) return []
  return [
    {
      id: image.path,
      alt: image.alt || image.path,
      path: image.path,
      source: { kind: EGallerySource.Context, path: image.path },
    },
  ]
}

const messageImagesOf = (args: {
  text: string
  attachments: readonly Attachment[] | undefined
}): Found[] => {
  const attachments = args.attachments ?? NO_ATTACHMENTS
  const inline = markdownImagesOf(args.text).flatMap((image) =>
    inlineImageOf({ image, attachments }),
  )
  const cards = attachmentImagesOf(
    attachments.filter((attachment) => attachment.reference !== true),
  )
  return [...inline, ...cards]
}

const segmentImagesOf = (segment: Segment): Found[] => {
  if (segment.kind === ESegmentKind.Images)
    return segment.images.map((image) => ({
      id: image.id,
      alt: image.alt,
      ...(image.path === undefined ? {} : { path: image.path }),
      source: { kind: EGallerySource.Picture, picture: image.picture },
    }))
  if (segment.kind === ESegmentKind.Message)
    return messageImagesOf({ text: segment.item.text, attachments: segment.item.attachments })
  return []
}

const agentTurnImagesOf = (args: { turn: AgentTurn; fold: TurnFold | null }): Found[] => {
  const { fold } = args
  const shown = new Set(fold?.shownWhenFolded.map((segment) => segment.id))
  const hidden = new Set(
    fold?.body.flatMap((segment) => (shown.has(segment.id) ? [] : [segment.id])),
  )
  return args.turn.segments.flatMap((segment) =>
    segmentImagesOf(segment).map((found) => ({ ...found, folded: hidden.has(segment.id) })),
  )
}

const turnImagesOf = (args: { turn: Turn; fold: TurnFold | null }): Found[] => {
  const { turn } = args
  switch (turn.kind) {
    case ETurnKind.User:
      if (turn.item.command !== undefined) return []
      return [
        ...attachmentImagesOf(turn.item.attachments ?? NO_ATTACHMENTS),
        ...messageImagesOf({ text: turn.item.text, attachments: NO_ATTACHMENTS }),
      ]
    case ETurnKind.AgentSaid:
      return messageImagesOf({ text: turn.item.text, attachments: turn.item.attachments })
    case ETurnKind.Report:
      return !turn.item.failed && isTeammateType(turn.item.agentType)
        ? messageImagesOf({ text: turn.item.report ?? '', attachments: turn.item.attachments })
        : attachmentImagesOf(turn.item.attachments ?? NO_ATTACHMENTS)
    case ETurnKind.Agent:
      return agentTurnImagesOf({ turn, fold: args.fold })
    default:
      return []
  }
}

export function galleryOf(turns: readonly Turn[]): readonly GalleryEntry[] {
  const seen = new Set<string>()
  const folds = turnFoldsOf(turns)
  return turns.flatMap((turn) =>
    turnImagesOf({ turn, fold: folds.get(turn.id) ?? null }).flatMap((found) => {
      const key = galleryKeyOf({ turnId: turn.id, id: found.id })
      if (seen.has(key)) return []
      seen.add(key)
      return [{ ...found, key, turnId: turn.id, folded: found.folded ?? false }]
    }),
  )
}
