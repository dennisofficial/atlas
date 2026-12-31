import { extname, isAbsolute, join } from 'node:path'

import { extensionForMediaType } from './media-extensions'

const FALLBACK_NAME = 'attachment'
const MAX_NAME_BYTES = 200
const CONTROL_CHARACTERS = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu
const EDGE_DOTS_AND_SPACES = /^[.\s]+|[.\s]+$/g
const HOME_VARIABLE = /^\$(?:HOME\b|\{HOME\})/

const bytesOf = (text: string): number => Buffer.byteLength(text, 'utf8')

const clipped = (name: string): string => {
  if (bytesOf(name) <= MAX_NAME_BYTES) return name
  const extension = bytesOf(extname(name)) < MAX_NAME_BYTES / 2 ? extname(name) : ''
  const stem = Array.from(name.slice(0, name.length - extension.length))
  while (bytesOf(`${stem.join('')}${extension}`) > MAX_NAME_BYTES) stem.pop()
  return `${stem.join('')}${extension}`
}

export const saveNameOf = (args: { name: string; mediaType: string }): string => {
  const last = args.name.split(/[/\\]/).at(-1) ?? ''
  const cleaned = last.replace(CONTROL_CHARACTERS, '').replace(EDGE_DOTS_AND_SPACES, '')
  const base = cleaned === '' ? FALLBACK_NAME : cleaned
  return clipped(extname(base) === '' ? `${base}${extensionForMediaType(args.mediaType)}` : base)
}

export const numberedName = (args: { name: string; index: number }): string => {
  if (args.index === 0) return args.name
  const extension = extname(args.name)
  return `${args.name.slice(0, args.name.length - extension.length)} (${args.index})${extension}`
}

export const downloadsDirectoryOf = (args: {
  platform: NodeJS.Platform
  home: string
  env: Readonly<Record<string, string | undefined>>
  isDirectory: (path: string) => boolean
}): string => {
  const configured = args.env.XDG_DOWNLOAD_DIR?.replace(HOME_VARIABLE, args.home)
  if (args.platform === 'linux' && configured !== undefined && isAbsolute(configured)) {
    return configured
  }
  const downloads = join(args.home, 'Downloads')
  return args.isDirectory(downloads) ? downloads : args.home
}
