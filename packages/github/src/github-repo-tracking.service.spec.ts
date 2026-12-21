import { ERepoTracking } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'
import { GithubAppInstallNoticeService } from './github-app-install-notice.service'
import { GithubAppInstallationsService } from './github-app-installations.service'
import { GithubConfig } from './github-config'
import { GithubRepoTrackingService } from './github-repo-tracking.service'
import { ensureUsers, seedRepoHook } from './testing/github-seed'
import type { GithubAppInstallationWebhookPayload } from './github-webhook.types'

const installations = new GithubAppInstallationsService()
const notice = new GithubAppInstallNoticeService(
  installations,
  new GithubConfig({ appSlug: 'atlas-by-dl' }),
)
const service = new GithubRepoTrackingService(notice)

async function ownRepos(args: {
  userId?: string
  projectId?: string
  repos: readonly string[]
}): Promise<void> {
  const userId = args.userId ?? 'usr_1'
  await ensureUsers(userId)
  await db.orm.public.Project.create({
    id: args.projectId ?? `prj_${userId}`,
    name: 'mine',
    ownerUserId: userId,
    additionalRepos: args.repos.map((repo) => ({ repo })),
  })
}

function seedAppCovering(repoFullName: string): Promise<void> {
  const payload: GithubAppInstallationWebhookPayload = {
    action: 'created',
    installation: {
      id: 2001,
      account: { login: 'HannibalAI', type: 'Organization' },
      suspended_at: null,
    },
    repositories: [{ full_name: repoFullName }],
  }
  return installations.applyInstallation(payload)
}

describe('GithubRepoTrackingService', () => {
  useTestDatabase()

  it('answers coverage per repo with one install url for polled repos', async () => {
    await seedAppCovering('HannibalAI/lotus-app')
    await seedRepoHook({
      repoFullName: 'HannibalAI/lotus-hooked',
      hookId: 11n,
      createdBy: 'usr_1',
    })
    await ownRepos({
      repos: ['HannibalAI/lotus-app', 'HannibalAI/lotus-hooked', 'HannibalAI/lotus-maintainer'],
    })
    const entries = await service.trackingFor({
      userId: 'usr_1',
      repos: ['HannibalAI/lotus-app', 'HannibalAI/lotus-hooked', 'HannibalAI/lotus-maintainer'],
    })
    expect(entries).toEqual([
      { repoFullName: 'hannibalai/lotus-app', tracking: ERepoTracking.App },
      { repoFullName: 'hannibalai/lotus-hooked', tracking: ERepoTracking.User },
      {
        repoFullName: 'hannibalai/lotus-maintainer',
        tracking: ERepoTracking.Polled,
        installUrl: 'https://github.com/apps/atlas-by-dl/installations/new',
      },
    ])
  })

  it('dedupes repos and normalises the github.com prefix', async () => {
    await ownRepos({ repos: ['HannibalAI/lotus-marketing'] })
    const entries = await service.trackingFor({
      userId: 'usr_1',
      repos: ['HannibalAI/lotus-marketing', 'github.com/HannibalAI/lotus-marketing'],
    })
    expect(entries).toEqual([
      {
        repoFullName: 'hannibalai/lotus-marketing',
        tracking: ERepoTracking.Polled,
        installUrl: 'https://github.com/apps/atlas-by-dl/installations/new',
      },
    ])
  })

  it('drops the install url for a polled repo the user dismissed, per user', async () => {
    await ownRepos({ userId: 'usr_1', repos: ['HannibalAI/lotus-maintainer'] })
    await ownRepos({ userId: 'usr_2', repos: ['HannibalAI/lotus-maintainer'] })
    await service.dismiss({ userId: 'usr_1', repoFullName: 'HannibalAI/lotus-maintainer' })
    const mine = await service.trackingFor({
      userId: 'usr_1',
      repos: ['HannibalAI/lotus-maintainer'],
    })
    const theirs = await service.trackingFor({
      userId: 'usr_2',
      repos: ['HannibalAI/lotus-maintainer'],
    })
    expect(mine).toEqual([
      { repoFullName: 'hannibalai/lotus-maintainer', tracking: ERepoTracking.Polled },
    ])
    expect(theirs[0]?.installUrl).toBe('https://github.com/apps/atlas-by-dl/installations/new')
  })

  it('offers no install url when the app slug is unset', async () => {
    await ownRepos({ repos: ['HannibalAI/lotus-maintainer'] })
    const withoutSlug = new GithubRepoTrackingService(
      new GithubAppInstallNoticeService(installations, new GithubConfig({})),
    )
    const entries = await withoutSlug.trackingFor({
      userId: 'usr_1',
      repos: ['HannibalAI/lotus-maintainer'],
    })
    expect(entries).toEqual([
      { repoFullName: 'hannibalai/lotus-maintainer', tracking: ERepoTracking.Polled },
    ])
  })

  describe('repository access', () => {
    const seedRepos = async () => {
      await ensureUsers('usr_1', 'usr_2')
      await db.orm.public.Project.create({
        id: 'prj_1',
        name: 'mine',
        ownerUserId: 'usr_1',
        repo: 'HannibalAI/lotus-owned',
        additionalRepos: [{ repo: 'HannibalAI/lotus-extra', branch: 'main' }],
      })
      await db.orm.public.Project.create({
        id: 'prj_2',
        name: 'theirs',
        ownerUserId: 'usr_2',
        repo: 'HannibalAI/lotus-theirs',
      })
      await db.orm.public.Session.create({
        id: 'ses_1',
        userId: 'usr_1',
        mainThreadId: 'thr_1',
        nextInboxId: 1,
        createdAt: new Date(),
        modelRef: 'anthropic/claude-haiku-4-5',
        modelEffort: 'medium',
        modelFast: false,
      })
      await db.orm.public.SessionPullRequest.create({
        sessionId: 'ses_1',
        repoFullName: 'HannibalAI/lotus-linked',
        prNumber: 7,
      })
    }

    it('answers only the repos the caller owns or linked from a session', async () => {
      await seedRepos()
      const entries = await service.trackingFor({
        userId: 'usr_1',
        repos: [
          'HannibalAI/lotus-owned',
          'HannibalAI/lotus-extra',
          'HannibalAI/lotus-linked',
          'HannibalAI/lotus-theirs',
          'HannibalAI/lotus-unmentioned',
        ],
      })
      expect(entries.map((entry) => entry.repoFullName)).toEqual([
        'hannibalai/lotus-owned',
        'hannibalai/lotus-extra',
        'hannibalai/lotus-linked',
      ])
    })

    it('answers nothing for a caller with no projects or sessions', async () => {
      await seedRepos()
      await ensureUsers('usr_3')
      expect(
        await service.trackingFor({
          userId: 'usr_3',
          repos: ['HannibalAI/lotus-owned', 'HannibalAI/lotus-theirs'],
        }),
      ).toEqual([])
    })

    it('keeps the install url dismissed per caller for an owned repo', async () => {
      await seedRepos()
      await service.dismiss({ userId: 'usr_1', repoFullName: 'HannibalAI/lotus-owned' })
      expect(
        await service.trackingFor({
          userId: 'usr_1',
          repos: ['HannibalAI/lotus-owned', 'HannibalAI/lotus-extra'],
        }),
      ).toEqual([
        { repoFullName: 'hannibalai/lotus-owned', tracking: ERepoTracking.Polled },
        {
          repoFullName: 'hannibalai/lotus-extra',
          tracking: ERepoTracking.Polled,
          installUrl: 'https://github.com/apps/atlas-by-dl/installations/new',
        },
      ])
    })
  })
})
