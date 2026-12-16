import { reorderedProjects, sidebarProjectMove } from '@dltech/atlas-client/stream'
import type { ProjectMove } from '@dltech/atlas-wire/web'

export { reorderedProjects }

export function projectMoveOf(args: {
  visibleIds: readonly string[]
  projectId: string
  to: number
}): ProjectMove | null {
  return sidebarProjectMove({ ids: args.visibleIds, projectId: args.projectId, to: args.to })
}
