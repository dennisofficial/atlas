import { imageOf, type ToolCall } from '@dltech/atlas-client/transcript'

export type ToolPictureView = {
  id: string
  hash: string
  alt: string
  width: number
  height: number
  mediaType: string
  size: number
}

export const TOOL_PICTURE_MAX_HEIGHT = 320

const fileNameOf = (path: string): string => path.split('/').at(-1) || path

export const pictureOf = (call: ToolCall): ToolPictureView | undefined => {
  const read = imageOf(call)
  if (call.image === undefined || read === null) return undefined
  const { media } = call.image
  return {
    id: `${call.callId}#image`,
    hash: media.hash,
    alt: fileNameOf(read.path),
    width: media.width,
    height: media.height,
    mediaType: media.mediaType,
    size: media.size,
  }
}

export const pictureBoxOf = (picture: {
  width: number
  height: number
}): { width: number; aspectRatio: number } => {
  if (picture.width <= 0 || picture.height <= 0) return { width: 256, aspectRatio: 4 / 3 }
  const scale = Math.min(1, TOOL_PICTURE_MAX_HEIGHT / picture.height)
  return { width: Math.round(picture.width * scale), aspectRatio: picture.width / picture.height }
}
