import {
  type TestflightLatestBuildReply,
  testflightLatestBuildInputSchema,
  testflightLatestBuildReplySchema,
} from '@dltech/atlas-wire'
import { Query, Router, UseMiddlewares } from 'nestjs-trpc'
import { SessionMiddleware } from '../../../_module/session/session.middleware'
import { TestflightService } from './testflight.service'

@Router({ alias: 'testflight' })
@UseMiddlewares(SessionMiddleware)
export class TestflightRouter {
  constructor(private readonly testflight: TestflightService) {}

  @Query({ input: testflightLatestBuildInputSchema, output: testflightLatestBuildReplySchema })
  latestBuild(): Promise<TestflightLatestBuildReply> {
    return this.testflight.latestBuild()
  }
}
