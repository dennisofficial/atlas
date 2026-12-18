import { ERepoTracking, trackingOf } from '@dltech/atlas-core'
import type { Tx } from '@dltech/atlas-db'

const ACTIVE_HOOK_STATUS = 'active'

export const pollBackedIn = async (params: { tx: Tx; repoFullName: string }): Promise<boolean> => {
  const installations = await params.tx.orm.public.GithubAppInstallation.select('repos')
    .where({ suspendedAt: null })
    .all()
  const hooks = await params.tx.orm.public.GithubRepoHook.select('repoFullName')
    .where({ status: ACTIVE_HOOK_STATUS })
    .all()
  const tracking = trackingOf({
    installationRepos: installations.flatMap((installation) =>
      (installation.repos ?? []).filter((repo): repo is string => repo !== null),
    ),
    hookedRepos: hooks.map((hook) => hook.repoFullName),
  })
  return tracking.trackingOf(params.repoFullName) === ERepoTracking.Polled
}
