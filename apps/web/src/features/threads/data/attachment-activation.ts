import { attachmentIsImage, attachmentSourceOf } from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'

import { openFreshUrl, type TabReserver } from './open-fresh-url'

export function storedFilePathnameOf(attachment: Attachment): string | undefined {
  if (attachmentIsImage(attachment)) return undefined
  const source = attachmentSourceOf(attachment)
  return source.kind === 'upload' ? source.pathname : undefined
}

export function attachmentActivationOf(args: {
  attachment: Attachment
  resolve: (pathname: string) => Promise<string | undefined>
  reserve?: TabReserver | undefined
}): (() => void) | undefined {
  const pathname = storedFilePathnameOf(args.attachment)
  if (pathname === undefined) return undefined
  return () => openFreshUrl({ resolve: () => args.resolve(pathname), reserve: args.reserve })
}
