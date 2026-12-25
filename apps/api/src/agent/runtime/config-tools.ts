import type { AgentFileSystemPort, ToolDefinition } from '@dltech/atlas-core'

import { CloudConfigTool } from '../agent-tools/cloud-config'
import { McpEditTool } from '../agent-tools/mcp-edit'
import type { CloudConfigStore } from '../config/cloud-config-store'
import type { ProjectPhotoPort } from '../project-photos/project-photo-port'

export const configToolsOf = (args: {
  store: CloudConfigStore | undefined
  projectId: string | null
  userId: string
  files: AgentFileSystemPort
  photos?: ProjectPhotoPort | undefined
}): readonly ToolDefinition[] => {
  if (args.store === undefined) return []
  const personal = args.store.forPersonal(args.userId)
  if (args.projectId === null) return [new CloudConfigTool({ personal })]
  const projectId = args.projectId
  const project = args.store.forProject({ projectId, userId: args.userId })
  const group = args.store.forGroupOfProject(projectId)
  const photo =
    args.photos === undefined
      ? undefined
      : { photos: args.photos, files: args.files, projectId, userId: args.userId }
  return [
    new CloudConfigTool({ personal, project, group, photo }),
    new McpEditTool({ client: project, projectId }),
  ]
}
