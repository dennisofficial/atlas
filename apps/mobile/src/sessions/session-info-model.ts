import { relativeTime } from '@dltech/atlas-client/settings'

import type { ISessionEntry } from './session-groups'
import { sessionStatusLabelOf } from './session-status-label'

export type TSessionInfo = {
  title: string
  timeline: string
  status: string
  model: string
  project: string
  branch: string
}

export const sessionInfoOf = ({
  entry,
  now,
}: {
  entry: ISessionEntry
  now: number
}): TSessionInfo => ({
  title: entry.title,
  timeline: `Created ${relativeTime({ from: entry.createdAt, now })}, updated ${relativeTime({
    from: entry.updatedAt,
    now,
  })}`,
  status: sessionStatusLabelOf(entry.status) ?? 'Idle',
  model: entry.model ?? 'Unknown',
  project: entry.projectName,
  branch: entry.branch ?? 'No branch yet',
})
