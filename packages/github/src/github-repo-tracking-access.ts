import { repoIdentityOf } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { z } from 'zod'

const repoBindingsSchema = z.array(z.object({ repo: z.string().min(1) }))

const boundReposOf = (bindings: unknown): string[] => {
  const parsed = repoBindingsSchema.safeParse(bindings)
  return parsed.success ? parsed.data.map((binding) => binding.repo) : []
}

const identitiesOf = (repos: readonly (string | null)[]): string[] =>
  repos.flatMap((repo) => {
    const identity = repo === null ? undefined : repoIdentityOf(repo)
    return identity === undefined ? [] : [identity]
  })

const projectReposOf = async (userId: string): Promise<Set<string>> => {
  const projects = await db.orm.public.Project.select('repo', 'additionalRepos')
    .where({ ownerUserId: userId })
    .all()
  return new Set(
    identitiesOf([
      ...projects.map((project) => project.repo),
      ...projects.flatMap((project) => boundReposOf(project.additionalRepos)),
    ]),
  )
}

const linkedReposOf = async (args: {
  userId: string
  repos: readonly string[]
}): Promise<string[]> => {
  if (args.repos.length === 0) return []
  const rows = await db.query(
    db.raw.sql`SELECT DISTINCT tracked."repoFullName" AS "repoFullName"
      FROM jsonb_array_elements_text(${JSON.stringify(args.repos)}::jsonb) AS asked("repoFullName")
      JOIN "public"."SessionPullRequest" AS tracked ON tracked."repoFullName" = asked."repoFullName"
      JOIN "public"."Session" AS owned ON owned."id" = tracked."sessionId"
      WHERE owned."userId" = ${args.userId}`
      .returnsRow({ repoFullName: 'pg/text@1' })
      .build(),
  )
  const linked: string[] = []
  for await (const row of rows) linked.push(row.repoFullName)
  return identitiesOf(linked)
}

export async function reposAccessibleTo(args: {
  userId: string
  repos: readonly string[]
}): Promise<Set<string>> {
  const asked = [...new Set(identitiesOf(args.repos))]
  if (asked.length === 0) return new Set()
  const projectRepos = await projectReposOf(args.userId)
  const unproven = asked.filter((repo) => !projectRepos.has(repo))
  const linked = await linkedReposOf({ userId: args.userId, repos: unproven })
  return new Set([...asked.filter((repo) => projectRepos.has(repo)), ...linked])
}
