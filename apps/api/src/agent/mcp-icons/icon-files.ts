export const ICON_FILE_PATTERN = /^[0-9a-f]{64}\.(png|jpg|webp)$/

export const ICON_ROUTE_PREFIX = '/v1/mcp-icons'

export const MAX_ICON_BYTES = 256 * 1024

export enum EIconMediaType {
  Png = 'image/png',
  Jpeg = 'image/jpeg',
  Webp = 'image/webp',
}

const EXTENSIONS: Readonly<Record<EIconMediaType, string>> = {
  [EIconMediaType.Png]: 'png',
  [EIconMediaType.Jpeg]: 'jpg',
  [EIconMediaType.Webp]: 'webp',
}

export const iconExtensionOf = (mediaType: EIconMediaType): string => EXTENSIONS[mediaType]

export const iconMediaTypeOfFile = (file: string): EIconMediaType | undefined => {
  if (!ICON_FILE_PATTERN.test(file)) return undefined
  if (file.endsWith('.png')) return EIconMediaType.Png
  return file.endsWith('.jpg') ? EIconMediaType.Jpeg : EIconMediaType.Webp
}

export const iconPathnameOf = (file: string): string => `mcp-icons/${file}`

export const iconUrlOf = (args: { publicUrl: string; file: string }): string =>
  `${args.publicUrl.replace(/\/+$/, '')}${ICON_ROUTE_PREFIX}/${args.file}`
