import { normalizedPrRepo, ERepoTracking, trackingOf, type RepoTracking } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { ERepoHookStatus } from './github-realtime.types'

export { ERepoTracking, trackingOf, type RepoTracking }

export async function readRepoTracking(): Promise<RepoTracking> {
  return trackingOf(await readSources())
}

async function readSources(): Promise<{
  installationRepos: string[]
  hookedRepos: string[]
}> {
  const installations = await db.orm.public.GithubAppInstallation.select('repos')
    .where({ suspendedAt: null })
    .all()
  const hooks = await db.orm.public.GithubRepoHook.select('repoFullName')
    .where({ status: ERepoHookStatus.Active })
    .all()
  return {
    installationRepos: installations.flatMap((installation) =>
      (installation.repos ?? []).filter((repo): repo is string => repo !== null),
    ),
    hookedRepos: hooks.map((hook) => normalizedPrRepo(hook.repoFullName)),
  }
}
