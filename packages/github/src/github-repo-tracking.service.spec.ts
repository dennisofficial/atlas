import { ERepoTracking } from '@dltech/atlas-core'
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
    await ensureUsers('usr_1', 'usr_2')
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
})
