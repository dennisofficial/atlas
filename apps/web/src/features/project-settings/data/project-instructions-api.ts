import { api, cloudCall } from '@/lib/api-client'

export type ProjectInstructionsDoc = { content: string; updatedAt: string | null }

export function fetchProjectInstructions(projectId: string): Promise<ProjectInstructionsDoc> {
  return cloudCall(api.projectResources.readInstructions.query({ projectId }))
}

export async function saveProjectInstructions(args: {
  projectId: string
  content: string
}): Promise<void> {
  await cloudCall(api.projectResources.saveInstructions.mutate(args))
}
