import type { TestflightLatestBuildReply } from '@dltech/atlas-wire'
import { Inject, Injectable, Logger } from '@nestjs/common'

import { EnvService } from '../../../_core/config/env/env.service'
import { AppStoreConnectClient, type FetchLike } from './app-store-connect-client'

export const TESTFLIGHT_FETCH = Symbol('TESTFLIGHT_FETCH')
export const TESTFLIGHT_CLOCK = Symbol('TESTFLIGHT_CLOCK')
export const TESTFLIGHT_CACHE_MS = 5 * 60 * 1000

const logger = new Logger('TestflightService')

@Injectable()
export class TestflightService {
  private readonly client: AppStoreConnectClient | null
  private lastGood: { buildNumber: string | null; fetchedAt: number } | null = null
  private inFlight: Promise<string | null> | null = null

  constructor(
    @Inject(EnvService) env: EnvService,
    @Inject(TESTFLIGHT_FETCH) fetch: FetchLike,
    @Inject(TESTFLIGHT_CLOCK) private readonly now: () => number,
  ) {
    const keyId = env.get('ASC_KEY_ID')
    const issuerId = env.get('ASC_ISSUER_ID')
    const privateKey = env.get('ASC_PRIVATE_KEY')
    this.client =
      keyId && issuerId && privateKey
        ? new AppStoreConnectClient({ credentials: { keyId, issuerId, privateKey }, fetch, now })
        : null
  }

  async latestBuild(): Promise<TestflightLatestBuildReply> {
    if (this.client === null) return { buildNumber: null }
    if (this.lastGood !== null && this.now() - this.lastGood.fetchedAt < TESTFLIGHT_CACHE_MS) {
      return { buildNumber: this.lastGood.buildNumber }
    }
    this.inFlight ??= this.refresh(this.client).finally(() => {
      this.inFlight = null
    })
    return { buildNumber: await this.inFlight }
  }

  private async refresh(client: AppStoreConnectClient): Promise<string | null> {
    try {
      const buildNumber = await client.newestTesterBuild()
      this.lastGood = { buildNumber, fetchedAt: this.now() }
      return buildNumber
    } catch (error) {
      logger.warn(`TestFlight build lookup failed: ${String(error)}`)
      return this.lastGood?.buildNumber ?? null
    }
  }
}
