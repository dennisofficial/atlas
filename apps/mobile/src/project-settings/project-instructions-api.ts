import type { ApiClient } from '@dltech/atlas-api-router'
import type { TInstructionsDoc } from '@dltech/atlas-client/settings'

export type TInheritedGroup = { groupId: string; name: string; text: string }

export const loadProjectInstructions = ({
  api,
  projectId,
}: {
  api: ApiClient
  projectId: string
}): Promise<TInstructionsDoc> =>
  api.projectResources.readInstructions
    .query({ projectId })
    .then((doc) => ({ text: doc.content, revision: 0 }))

export const saveProjectInstructions = async ({
  api,
  projectId,
  content,
}: {
  api: ApiClient
  projectId: string
  content: string
}): Promise<void> => {
  await api.projectResources.saveInstructions.mutate({ projectId, content })
}

export const loadInheritedGroup = async ({
  api,
  projectId,
}: {
  api: ApiClient
  projectId: string
}): Promise<TInheritedGroup | null> => {
  const project = await api.projects.get.query({ projectId })
  if (project.groupId === null) return null
  const groupId = project.groupId
  const [{ groups }, doc] = await Promise.all([
    api.projectGroups.list.query(),
    api.groupResources.instructions.query({ groupId }),
  ])
  const name = groups.find((group) => group.id === groupId)?.name
  return name === undefined ? null : { groupId, name, text: doc.content }
}
