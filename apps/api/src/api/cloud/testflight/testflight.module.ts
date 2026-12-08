import { Module } from '@nestjs/common'
import type { FetchLike } from './app-store-connect-client'
import { TestflightRouter } from './testflight.router'
import { TESTFLIGHT_CLOCK, TESTFLIGHT_FETCH, TestflightService } from './testflight.service'

const globalFetch: FetchLike = (url, init) => fetch(url, init)

@Module({
  providers: [
    TestflightRouter,
    TestflightService,
    { provide: TESTFLIGHT_FETCH, useValue: globalFetch },
    { provide: TESTFLIGHT_CLOCK, useValue: Date.now },
  ],
})
export class TestflightModule {}
