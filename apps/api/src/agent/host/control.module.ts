import { Module, type Provider } from '@nestjs/common'
import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import type { Db } from '@dltech/atlas-db'
import { githubAppTargetStatesOf } from '@dltech/atlas-github'
import type { HostBus, PodCallBus } from '@dltech/atlas-host'
import type { LogPort, ProductAnalytics } from '@dltech/atlas-observability'
import { analyticsAppendHook } from '../analytics/append-hook'
import { PRODUCT_ANALYTICS } from '../analytics/tokens'

import {
  commandOutputRelayOf,
  createCommandOutputBus,
  type CommandOutputBus,
} from '../bus/command-output-bus'
import { createHostBus } from '../bus/host-bus'
import { startPgWakeListener, type PgWakeListener } from '../bus/pg-wake-listener'
import { createRedisLiveFrames, type RedisLiveFrames } from '../bus/redis-live-frames'
import { createRedisPodCallBus } from '../bus/redis-pod-call-bus'
import { databaseUrlWithTls } from '../config/database-url'
import type { AgentHostEnv } from '../config/env'
import { JobsProjectDispatcher } from '../../_core/ports/job-dispatcher'
import { composedPluginsOf, controlEventSchema } from '../registered-plugins'
import { FollowStack } from './follow-stack'
import { podResizeOnIdleOf } from './pod-resize-on-idle.port'
import { viewCatchUpFailureLogOf } from './view-catch-up-failure'
import {
  AGENT_HOST_ENV,
  COMMAND_OUTPUT_BUS,
  CONTROL_PLANE,
  DB,
  FOLLOW_STACK,
  HOST_BUS,
  LIVE_FRAMES,
  LOG,
  POD_CALL_BUS,
  WAKE_LISTENER,
} from './tokens'

const controlPlaneProvider: Provider = {
  provide: CONTROL_PLANE,
  useFactory: (
    db: Db,
    analytics: ProductAnalytics,
    env: AgentHostEnv,
    dispatcher: JobsProjectDispatcher,
    log: LogPort,
  ): ControlPlane => {
    const composedPlugins = composedPluginsOf(env)
    return new ControlPlane({
      store: new PostgresControlStore(db),
      eventSchema: controlEventSchema,
      pluginViews: composedPlugins.views,
      appendHooks: [...composedPlugins.control.hooks, analyticsAppendHook(analytics)],
      viewHooks: [podResizeOnIdleOf({ dispatcher, log })],
      targetStates: githubAppTargetStatesOf(env.githubApp),
      onViewCatchUpFailure: viewCatchUpFailureLogOf(log),
    })
  },
  inject: [DB, PRODUCT_ANALYTICS, AGENT_HOST_ENV, JobsProjectDispatcher, LOG],
}

const liveFramesProvider: Provider = {
  provide: LIVE_FRAMES,
  useFactory: (env: AgentHostEnv, log: LogPort): RedisLiveFrames =>
    createRedisLiveFrames({ url: env.redisUrl, log }),
  inject: [AGENT_HOST_ENV, LOG],
}

const podCallBusProvider: Provider = {
  provide: POD_CALL_BUS,
  useFactory: (env: AgentHostEnv, log: LogPort): PodCallBus =>
    createRedisPodCallBus({ url: env.redisUrl, log }),
  inject: [AGENT_HOST_ENV, LOG],
}

const wakeListenerProvider: Provider = {
  provide: WAKE_LISTENER,
  useFactory: (env: AgentHostEnv, log: LogPort): PgWakeListener =>
    startPgWakeListener({ url: databaseUrlWithTls(env.databaseDirectUrl), log }),
  inject: [AGENT_HOST_ENV, LOG],
}

const commandOutputBusProvider: Provider = {
  provide: COMMAND_OUTPUT_BUS,
  useFactory: (env: AgentHostEnv, log: LogPort): CommandOutputBus =>
    createCommandOutputBus({ url: env.redisUrl, log }),
  inject: [AGENT_HOST_ENV, LOG],
}

const hostBusProvider: Provider = {
  provide: HOST_BUS,
  useFactory: (
    wakes: PgWakeListener,
    liveFrames: RedisLiveFrames,
    output: CommandOutputBus,
  ): HostBus => createHostBus({ wakes, liveFrames, commandOutput: commandOutputRelayOf(output) }),
  inject: [WAKE_LISTENER, LIVE_FRAMES, COMMAND_OUTPUT_BUS],
}

const followStackProvider: Provider = {
  provide: FOLLOW_STACK,
  useFactory: (
    env: AgentHostEnv,
    db: Db,
    plane: ControlPlane,
    log: LogPort,
    analytics: ProductAnalytics,
  ): FollowStack => new FollowStack({ env, db, plane, log, analytics }),
  inject: [AGENT_HOST_ENV, DB, CONTROL_PLANE, LOG, PRODUCT_ANALYTICS],
}

@Module({
  providers: [
    controlPlaneProvider,
    liveFramesProvider,
    podCallBusProvider,
    wakeListenerProvider,
    commandOutputBusProvider,
    hostBusProvider,
    followStackProvider,
  ],
  exports: [
    CONTROL_PLANE,
    LIVE_FRAMES,
    WAKE_LISTENER,
    COMMAND_OUTPUT_BUS,
    HOST_BUS,
    FOLLOW_STACK,
    POD_CALL_BUS,
  ],
})
export class ControlModule {}
