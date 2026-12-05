import type { ProjectSave } from '@dltech/atlas-wire/web'

import type { SecretPair } from '../access/secrets'

export interface ProjectSubmission {
  projectId: string | null
  remaining: readonly SecretPair[]
}

export async function submitProject({
  body,
  progress,
  createProject,
  putSecret,
}: {
  body: ProjectSave
  progress: ProjectSubmission
  createProject: (body: ProjectSave) => Promise<{ id: string }>
  putSecret: (args: SecretPair & { projectId: string }) => Promise<void>
}): Promise<void> {
  if (progress.projectId === null) {
    progress.projectId = (await createProject(body)).id
  }
  while (progress.remaining.length > 0) {
    const pair = progress.remaining[0]
    if (!pair) return
    await putSecret({ projectId: progress.projectId, ...pair })
    progress.remaining = progress.remaining.slice(1)
  }
}
