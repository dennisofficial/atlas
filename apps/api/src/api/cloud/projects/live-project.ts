import type { Row } from '@dltech/atlas-db'
import { projectRepoSchema, type Project, type ProjectRepo } from '@dltech/atlas-wire'

const repoListSchema = projectRepoSchema.array()

export const reposOf = (row: Row<'Project'>): ProjectRepo[] => {
  const parsed = repoListSchema.safeParse(row.additionalRepos)
  return parsed.success ? parsed.data : []
}

export function toProject(row: Row<'Project'>): Project {
  return {
    id: row.id,
    name: row.name,
    repo: row.repo,
    baseBranch: row.baseBranch,
    additionalRepos: reposOf(row),
    groupId: row.groupId,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}
