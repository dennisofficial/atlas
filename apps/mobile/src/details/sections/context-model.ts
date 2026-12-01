import type { ContextMirrorFile } from '@dltech/atlas-protocol'
import {
  type ContextChange,
  contextTreeOf,
  fileSizeLabelOf,
  isMarkdownPath,
} from '@dltech/atlas-session-details'

export type ContextRowView = {
  path: string
  name: string
  depth: number
  isDirectory: boolean
  expanded: boolean
}

export const visibleContextRowsOf = (args: {
  files: readonly { path: string }[]
  open: readonly string[]
  directory?: string
  depth?: number
}): ContextRowView[] => {
  const directory = args.directory ?? ''
  const depth = args.depth ?? 0
  return contextTreeOf({ files: args.files, directory }).flatMap((entry) => {
    const path = directory === '' ? entry.name : `${directory}/${entry.name}`
    const expanded = entry.isDirectory && args.open.includes(path)
    const row: ContextRowView = {
      path,
      name: entry.name,
      depth,
      isDirectory: entry.isDirectory,
      expanded,
    }
    if (!expanded) return [row]
    return [row, ...visibleContextRowsOf({ ...args, directory: path, depth: depth + 1 })]
  })
}

export const toggledOpenOf = (args: { open: readonly string[]; path: string }): string[] =>
  args.open.includes(args.path)
    ? args.open.filter((held) => held !== args.path)
    : [...args.open, args.path]

export enum EContextSection {
  Hidden = 'hidden',
  Failed = 'failed',
  Ready = 'ready',
}

export const contextSectionOf = (args: {
  files: readonly { path: string }[] | undefined
  failed: boolean
}): EContextSection => {
  if (args.files === undefined) return args.failed ? EContextSection.Failed : EContextSection.Hidden
  return args.files.length === 0 ? EContextSection.Hidden : EContextSection.Ready
}

export const refreshKeyOf = (args: {
  changed: ContextChange | undefined
  turnEnds: number
}): string => `${args.changed?.seq ?? 0}:${args.turnEnds}`

export enum EContextFileView {
  Loading = 'loading',
  Failed = 'failed',
  Pending = 'pending',
  Markdown = 'markdown',
  Code = 'code',
  Image = 'image',
  Reference = 'reference',
}

export type ContextFileView =
  | { type: EContextFileView.Loading }
  | { type: EContextFileView.Failed }
  | { type: EContextFileView.Pending }
  | { type: EContextFileView.Markdown; content: string; truncated: boolean }
  | { type: EContextFileView.Code; content: string; language: string; truncated: boolean }
  | { type: EContextFileView.Image; url: string; size: string }
  | { type: EContextFileView.Reference; url: string; description: string }

export const extensionOf = (path: string): string => {
  const name = path.split('/').at(-1) ?? path
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase()
}

export const fileNameOf = (path: string): string => path.split('/').at(-1) ?? path

export const contextFileViewOf = (args: {
  file: ContextMirrorFile | undefined
  failed: boolean
}): ContextFileView => {
  const { file } = args
  if (file === undefined) {
    return { type: args.failed ? EContextFileView.Failed : EContextFileView.Loading }
  }
  if (file.type === 'pending') return { type: EContextFileView.Pending }
  if (file.type === 'text') {
    if (isMarkdownPath(file.path)) {
      return { type: EContextFileView.Markdown, content: file.content, truncated: file.truncated }
    }
    return {
      type: EContextFileView.Code,
      content: file.content,
      language: extensionOf(file.path),
      truncated: file.truncated,
    }
  }
  if (file.type === 'image') {
    return { type: EContextFileView.Image, url: file.url, size: fileSizeLabelOf(file.bytes) }
  }
  return {
    type: EContextFileView.Reference,
    url: file.type === 'binary' ? file.downloadUrl : file.url,
    description: `${file.mime}, ${fileSizeLabelOf(file.bytes)}`,
  }
}
