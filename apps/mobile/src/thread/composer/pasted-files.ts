import type { PastedFilePayload, PasteEventPayload } from 'expo-paste-input'

import { mediaTypeOf, type PickedFile } from './attachment-plan'
import { pastedFileOf } from './paste-image'

const NAMES_WITHOUT_EXTENSION: ReadonlySet<string> = new Set([
  'makefile',
  'gnumakefile',
  'dockerfile',
  'gemfile',
  'rakefile',
  'podfile',
])

const namedFileOf = (args: { file: PastedFilePayload; at: number; index: number }): string => {
  const { name, extensions } = args.file
  const suffix = args.index === 0 ? '' : `-${args.index + 1}`
  const base = name === undefined || name === '' ? `pasted-${args.at}${suffix}` : name
  const extension = extensions[0]
  if (extension === undefined || NAMES_WITHOUT_EXTENSION.has(base.toLowerCase())) return base
  const complete = extensions.some((known) =>
    base.toLowerCase().endsWith(`.${known.toLowerCase()}`),
  )
  return complete ? base : `${base}.${extension}`
}

export const pastedFilesOf = (args: { payload: PasteEventPayload; at: number }): PickedFile[] => {
  const { payload, at } = args
  if (payload.type === 'images')
    return payload.uris.map((uri, index) => pastedFileOf({ uri, at, index }))
  if (payload.type !== 'files') return []
  return payload.files.map((file, index) => ({
    name: namedFileOf({ file, at, index }),
    size: 0,
    mediaType: mediaTypeOf(file.mediaType),
    uri: file.uri,
  }))
}
