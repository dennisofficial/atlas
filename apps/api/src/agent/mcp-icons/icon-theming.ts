import {
  DARK_BACKGROUND,
  LIGHT_BACKGROUND,
  edgeContrastOf,
  themedIconOf,
  type MeasuredIcon,
  type ThemedIcon,
} from '@dltech/atlas-plugin-mcp/core'

import type { EIconMediaType } from './icon-files'
import { pixelsOf } from './icon-pixels'

export type IconBytes = { bytes: Uint8Array; mediaType: EIconMediaType }

export type IconBytesLoader = (file: string) => Promise<IconBytes | undefined>

const UNMEASURED_CONTRAST = { light: Number.POSITIVE_INFINITY, dark: Number.POSITIVE_INFINITY }

const measuredOf = async (args: {
  file: string | null
  load: IconBytesLoader
}): Promise<MeasuredIcon | undefined> => {
  if (args.file === null) return undefined
  const stored = await args.load(args.file)
  const image = stored === undefined ? undefined : pixelsOf(stored)
  if (image === undefined) return { file: args.file, contrast: UNMEASURED_CONTRAST }
  return {
    file: args.file,
    contrast: {
      light: edgeContrastOf({ ...image, background: LIGHT_BACKGROUND }),
      dark: edgeContrastOf({ ...image, background: DARK_BACKGROUND }),
    },
  }
}

export const themedFilesOf = async (args: {
  light: string | null
  dark: string | null
  load: IconBytesLoader
}): Promise<ThemedIcon | undefined> => {
  const light = await measuredOf({ file: args.light, load: args.load })
  const dark =
    args.dark === args.light ? light : await measuredOf({ file: args.dark, load: args.load })
  return themedIconOf({ light, dark })
}
