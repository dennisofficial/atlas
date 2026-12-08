import type { AppendBody } from '../record/append-drafts'

const LIST_LIMIT = 20

const listOf = (paths: readonly string[]): string => {
  const shown = paths.slice(0, LIST_LIMIT).map((path) => `- ${path}`)
  const more = paths.length - shown.length
  return [...shown, ...(more > 0 ? [`- and ${more} more`] : [])].join('\n')
}

export const contextRestoreReportOf = (args: {
  missing: readonly string[]
  failed: readonly string[]
}): AppendBody | undefined => {
  const parts: string[] = []
  if (args.missing.length > 0) {
    parts.push(
      `The context folder was restored after the pod replace, but these files are lost because their stored copy is gone:\n${listOf(args.missing)}`,
    )
  }
  if (args.failed.length > 0) {
    parts.push(
      `The context folder is not fully restored after the pod replace. Atlas retries at the next turn, and the context folder does not sync until then. These files are not back yet:\n${listOf(args.failed)}`,
    )
  }
  if (parts.length === 0) return undefined
  return { type: 'sandbox-setup-reported', text: parts.join('\n\n'), failed: true }
}
