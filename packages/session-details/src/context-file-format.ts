const MARKDOWN_PATH = /\.(md|markdown|mdx)$/i

export const isMarkdownPath = (path: string): boolean => MARKDOWN_PATH.test(path)

export const fileSizeLabelOf = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}
