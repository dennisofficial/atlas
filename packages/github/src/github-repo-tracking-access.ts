import { normalizedPrRepo } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { z } from 'zod'

const repoBindingsSchema = z.array(z.object({ repo: z.string().min(1) }))

const boundReposOf = (bindings: unknown): string[] => {
  const parsed = repoBindingsSchema.safeParse(bindings)
  return parsed.success ? parsed.data.map((binding) => binding.repo) : []
}

export async function reposAccessibleTo(userId: string): Promise<Set<string>> {
  const projects = await db.orm.public.Project.select('repo', 'additionalRepos')
    .where({ ownerUserId: userId })
    .all()
  const sessions = await db.orm.public.Session.select('id').where({ userId }).all()
  const sessionIds = sessions.map((session) => session.id)
  const pullRequests =
    sessionIds.length === 0
      ? []
      : await db.orm.public.SessionPullRequest.select('repoFullName')
          .where((row) => row.sessionId.in(sessionIds))
          .all()
  return new Set(
    [
      ...projects.map((project) => project.repo),
      ...projects.flatMap((project) => boundReposOf(project.additionalRepos)),
      ...pullRequests.map((pullRequest) => pullRequest.repoFullName),
    ]
      .filter((repo): repo is string => repo !== null && repo.length > 0)
      .map(normalizedPrRepo),
  )
}
