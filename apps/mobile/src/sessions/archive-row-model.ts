import { relativeTime } from '@dltech/atlas-client/settings'
import type { SessionSummary } from '@dltech/atlas-protocol'

export const ARCHIVE_UNTITLED = 'Untitled'

export const archiveTitleOf = (summary: SessionSummary): string => {
  const title = summary.title?.trim() ?? ''
  return title.length === 0 ? ARCHIVE_UNTITLED : title
}

export const archiveExcerptOf = (summary: SessionSummary): string | null => {
  const excerpt = summary.excerpt?.trim() ?? ''
  return excerpt.length === 0 ? null : excerpt
}

export const archiveMetaOf = ({
  summary,
  projectName,
  now,
}: {
  summary: SessionSummary
  projectName: string | null
  now: number
}): string => {
  const archived = `archived ${relativeTime({ from: summary.archivedAt ?? summary.updatedAt, now })}`
  return projectName === null ? archived : `${projectName}, ${archived}`
}
