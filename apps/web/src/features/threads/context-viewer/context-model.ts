import { isMarkdownPath } from '@dltech/atlas-session-details'

export { fileSizeLabelOf, isMarkdownPath } from '@dltech/atlas-session-details'

const HTML_PATH = /\.html?$/i

export enum EContextView {
  Rendered = 'rendered',
  Source = 'source',
}

export enum ERenderKind {
  Markdown = 'markdown',
  Html = 'html',
}

export const isHtmlPath = (path: string): boolean => HTML_PATH.test(path)

export const renderKindOf = (path: string): ERenderKind | null => {
  if (isMarkdownPath(path)) return ERenderKind.Markdown
  if (isHtmlPath(path)) return ERenderKind.Html
  return null
}
