import { ERepoTracking, normalizedPrRepo } from '@dltech/atlas-core'
import { GithubAppInstallNoticeService } from './github-app-install-notice.service'
import { reposAccessibleTo } from './github-repo-tracking-access'
import { readRepoTracking } from './github-repo-coverage'

export type RepoTrackingEntry = {
  repoFullName: string
  tracking: ERepoTracking
  installUrl?: string
}

export class GithubRepoTrackingService {
  constructor(private readonly installNotice: GithubAppInstallNoticeService) {}

  async trackingFor(args: {
    userId: string
    repos: readonly string[]
  }): Promise<RepoTrackingEntry[]> {
    const accessible = await reposAccessibleTo(args.userId)
    const repos = [
      ...new Set(args.repos.map(normalizedPrRepo).filter((repo) => accessible.has(repo))),
    ]
    if (repos.length === 0) return []
    const coverage = await readRepoTracking()
    const polled = repos.filter((repo) => coverage.trackingOf(repo) === ERepoTracking.Polled)
    const dismissed = await this.installNotice.dismissedAmong({
      userId: args.userId,
      repoFullNames: polled,
    })
    const installUrl = polled.length === 0 ? null : this.installNotice.installUrl()
    return repos.map((repo) => {
      const tracking = coverage.trackingOf(repo)
      const offersInstall = tracking === ERepoTracking.Polled && !dismissed.has(repo)
      return {
        repoFullName: repo,
        tracking,
        ...(offersInstall && installUrl !== null ? { installUrl } : {}),
      }
    })
  }

  async dismiss(args: { userId: string; repoFullName: string }): Promise<void> {
    await this.installNotice.dismiss({
      userId: args.userId,
      repoFullName: normalizedPrRepo(args.repoFullName),
    })
  }
}
