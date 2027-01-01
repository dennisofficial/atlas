import { db, type Row } from '@dltech/atlas-db'
import { endSubscriptionsIn } from '@dltech/atlas-control'
import { controlTxOf } from '@dltech/atlas-control/postgres'
import {
  normalizedPrRepo,
  EPrSource,
  EPrState,
  ETargetOutcome,
  ETrackingTransport,
  ESubscriptionActor,
  ESubscriptionEnd,
} from '@dltech/atlas-core'
import { GithubHeadReads } from './github-head-reads'
import {
  dropLapsedSubscriptionsWithoutThread,
  lapsedSubscriptionsWithThread,
} from './github-lapsed-subscriptions'
import { applyObservedPull } from './github-pr-observed-pull'
import { GithubPrStore } from './github-pr-store'
import { mergeabilityObservationOfSample, pullObservationOfRest } from './github-pr-observations'
import { TransportSelector } from './github-transport-selector'
import { pullRequestStateOf, type RestPullRequest } from './github-pull-request-mapping'
import { EGithubCallSource } from './github-call-log'
import { GithubHookLifecycleService } from './github-hook-lifecycle.service'
import { githubLogOf } from './github-log'
import { GithubRequestCoordinator } from './github-request-coordinator'
import { readRepoTracking } from './github-repo-coverage'
import { renewBacklogPullTargets } from './github-backlog-pull-targets'
import { renewTrackedHeadTargets } from './github-tracked-head-renewal'
import { parkedAttemptOf, refreshGithubQueue, type TargetAttempt } from './github-refresh-queue'
import { ensurePullTarget } from './github-refresh-seed'
import { CLAIM_BATCH } from './github-due-scheduler'
import {
  withGithubRequestBudget,
  credentialFingerprint,
  withGithubCallCategory,
} from './github-request-budget'
import { EGithubHttpCategory } from './github-request-coordinator.types'
import {
  GithubUserReadFailed,
  GithubUserReads,
  type PullObservationRead,
} from './github-user-reads'
import type { WorkflowRunReads } from './github-run-reads'
import { pollWorkflowRunSubscriptions } from './github-workflow-run-poll'
import { GithubService } from './github.service'

export class GithubPollSweeperService {
  private readonly logger = githubLogOf(GithubPollSweeperService.name)
  constructor(
    private readonly github: GithubService,
    private readonly reads: GithubUserReads,
    private readonly hooks: GithubHookLifecycleService,
    private readonly coordinator: GithubRequestCoordinator,
    private readonly headReads: GithubHeadReads,
    private readonly store: GithubPrStore,
    private readonly runReads: WorkflowRunReads,
  ) {}

  async handlePoll(args: { limit?: number } = {}): Promise<void> {
    await this.endExpired()
    await renewTrackedHeadTargets({})
    await renewBacklogPullTargets({})
    try {
      await withGithubRequestBudget({
        store: this.coordinator,
        run: () => this.sweep(args),
      })
    } catch (failure) {
      this.logger.warn(`GitHub poll sweep paused; retrying next sweep: ${String(failure)}`)
    }
  }

  private async sweep(args: { limit?: number }): Promise<void> {
    try {
      await refreshGithubQueue({
        deps: {
          hooks: this.hooks,
          transport: new TransportSelector(readRepoTracking),
          logger: this.logger,
          refresh: (target) => this.pollOne(target),
          lookUp: (target, transport) => this.lookUp({ target, transport }),
        },
        now: new Date(),
        limit: args.limit ?? CLAIM_BATCH,
      })
    } catch (failure) {
      this.logger.warn(`GitHub refresh queue paused; retrying next sweep: ${String(failure)}`)
    }
    try {
      await pollWorkflowRunSubscriptions({
        findToken: (request) => this.github.findToken(request),
        reads: this.runReads,
        tracking: await readRepoTracking(),
        logger: this.logger,
      })
    } catch (failure) {
      this.logger.warn(`GitHub workflow-run poll paused; retrying next sweep: ${String(failure)}`)
    }
  }

  private async endExpired(): Promise<void> {
    const at = new Date().toISOString()
    await dropLapsedSubscriptionsWithoutThread({ at })
    const lapsed = await lapsedSubscriptionsWithThread({ at })
    if (lapsed.length === 0) return
    const ended = await db.transaction((tx) =>
      endSubscriptionsIn({
        tx: controlTxOf(tx),
        rows: lapsed,
        by: ESubscriptionActor.Clock,
        reason: ESubscriptionEnd.Expired,
        at,
        endedBefore: at,
      }),
    )
    if (ended > 0) this.logger.log(`ended ${ended} expired subscriptions`)
  }

  private async lookUp(args: {
    target: Row<'GithubTrackingTarget'>
    transport: ETrackingTransport
  }): Promise<TargetAttempt> {
    const { target } = args
    const token = await this.github.findToken({ userId: target.userId })
    if (token === undefined) return { outcome: ETargetOutcome.CredentialLimited }
    try {
      if (target.kind === 'head') {
        const held = await this.recordHeadPulls({
          target,
          token,
          refreshFound: args.transport === ETrackingTransport.Polled,
        })
        if (held !== undefined) return held
      } else if (target.prNumber > 0) {
        const result = await this.pollOne({
          userId: target.userId,
          repoFullName: target.repoFullName,
          prNumber: target.prNumber,
          token,
        })
        if (result.outcome !== ETargetOutcome.Polled) return result
      }
    } catch (failure) {
      return parkedAttemptOf(failure, this.logger)
    }
    await db.orm.public.GithubTrackingTarget.where({ id: target.id }).update({
      lookedUpAt: new Date(),
    })
    return { outcome: ETargetOutcome.LookedUp }
  }

  private async recordHeadPulls(args: {
    target: Row<'GithubTrackingTarget'>
    token: string
    refreshFound: boolean
  }): Promise<TargetAttempt | undefined> {
    const headRepo = normalizedPrRepo(args.target.repoFullName)
    const parent = await this.headReads.parentOf({ token: args.token, repoFullName: headRepo })
    const repos = parent === null ? [headRepo] : [headRepo, parent]
    let held: TargetAttempt | undefined
    for (const repoFullName of repos) {
      const pulls = await this.headReads.pullsByHead({
        token: args.token,
        repoFullName,
        headRepoFullName: headRepo,
        branch: args.target.branch,
      })
      for (const pull of pulls) {
        await this.recordPull({ repoFullName, pull })
        const state = pullRequestStateOf(pull)
        if (state === EPrState.Merged || state === EPrState.Closed) continue
        const tracked = await ensurePullTarget({
          userId: args.target.userId,
          repoFullName,
          prNumber: pull.number,
          liveUntil: args.target.liveUntil,
          now: new Date(),
        })
        if (!args.refreshFound || tracked) continue
        const attempt = await withGithubCallCategory(EGithubHttpCategory.Refresh, () =>
          this.pollOne({
            userId: args.target.userId,
            repoFullName,
            prNumber: pull.number,
            token: args.token,
          }),
        )
        if (attempt.outcome !== ETargetOutcome.Polled) held = attempt
      }
    }
    return held
  }

  private async recordPull(args: { repoFullName: string; pull: RestPullRequest }): Promise<void> {
    await this.applyPull({
      repoFullName: args.repoFullName,
      pull: args.pull,
      source: EPrSource.HeadDiscovery,
    })
  }

  private applyPull(args: {
    repoFullName: string
    pull: RestPullRequest
    source: EPrSource
  }): Promise<unknown> {
    const observedAt = new Date().toISOString()
    const observation = pullObservationOfRest({
      repoFullName: args.repoFullName,
      pull: args.pull,
      updatedAt: args.pull.updated_at,
      observedAt,
      source: args.source,
    })
    if (observation === null) {
      this.logger.warn(
        `skipping the pull for ${args.repoFullName}#${args.pull.number}: incomplete fields`,
      )
      return Promise.resolve()
    }

    return this.store.apply({
      repoFullName: args.repoFullName,
      prNumber: args.pull.number,
      observations: [observation],
    })
  }

  private async applyObservedPull(args: {
    repoFullName: string
    read: PullObservationRead
    source: EPrSource
  }): Promise<void> {
    const { read } = args
    const observedAt = read.mergeability.observedAt
    const observation = pullObservationOfRest({
      repoFullName: args.repoFullName,
      pull: read.pull,
      updatedAt: read.pull.updated_at,
      observedAt,
      source: args.source,
    })
    if (observation === null) {
      this.logger.warn(
        `skipping the pull for ${args.repoFullName}#${read.pull.number}: incomplete fields`,
      )
      return
    }
    await applyObservedPull({
      store: this.store,
      repoFullName: args.repoFullName,
      prNumber: read.pull.number,
      observations: [
        observation,
        mergeabilityObservationOfSample({ sample: read.mergeability, source: args.source }),
      ],
      headSha: read.headSha,
      checks: read.checks,
      protection: read.protection,
    })
  }

  private async pollOne(args: {
    userId: string
    repoFullName: string
    prNumber: number
    token?: string | undefined
  }): Promise<TargetAttempt> {
    const token = args.token ?? (await this.github.findToken({ userId: args.userId }))
    if (token === undefined) return { outcome: ETargetOutcome.CredentialLimited }
    const repoFullName = normalizedPrRepo(args.repoFullName)
    const [owner, repo] = repoFullName.split('/') as [string, string]
    let read: PullObservationRead
    try {
      read = await this.reads.readPullRequestObservation({
        source: EGithubCallSource.PollSweep,
        token,
        owner,
        repo,
        number: args.prNumber,
      })
    } catch (failure) {
      if (failure instanceof GithubUserReadFailed && failure.rateLimited) {
        const until = Date.now() + 60_000
        await this.coordinator.blockHttpUntil({
          until,
          credentialFingerprint: credentialFingerprint(token),
          resource: 'core',
        })
        return { outcome: ETargetOutcome.CredentialLimited, retryAtMs: until }
      }
      return parkedAttemptOf(failure, this.logger)
    }
    await this.applyObservedPull({ repoFullName, read, source: EPrSource.Poll })

    return { outcome: ETargetOutcome.Polled }
  }
}
