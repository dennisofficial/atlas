import { afterEach, describe, expect, it } from 'bun:test'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { CommandOutputFrame, CommandOutputWatch } from '@dltech/atlas-protocol'
import { EventSource } from 'eventsource'

import { SESSION_VERIFIER } from '../../../_core/ports/session-verifier'
import { SessionMiddleware } from '../../../_module/session/session.middleware'
import {
  createMiddlewareApp,
  UNTHROTTLED_RATE_LIMIT,
} from '../../../_module/trpc/trpc-middleware.fixture'
import { COMMAND_OUTPUT_BUS, commandOutputRelayOf, type CommandOutputBus } from '../../../agent'
import { HostDrainHook } from '../../host-drain-hook'
import { DrainStateService } from '../health/drain-state.service'
import { CommandOutputRouter } from './command-output.router'
import { CommandOutputService } from './command-output.service'
import { SessionsService } from './sessions.service'

const CALL = { sessionId: 'ses-1', callId: 'cal-1' }

const localBusOf = (): CommandOutputBus => {
  const watchers = new Set<(watch: CommandOutputWatch) => void>()
  const listeners = new Set<(frame: CommandOutputFrame) => void>()
  return {
    onWatch: (listener) => {
      watchers.add(listener)
      return () => void watchers.delete(listener)
    },
    requestWatch: async (watch) => {
      for (const listener of watchers) listener(watch)
    },
    publish: async ({ frame }) => {
      for (const listener of listeners) listener(frame)
    },
    subscribe: async ({ listener }) => {
      listeners.add(listener)
      return async () => void listeners.delete(listener)
    },
    close: async () => undefined,
  }
}

const appOf = (bus: CommandOutputBus): Promise<NestExpressApplication> =>
  createMiddlewareApp({
    rateLimit: UNTHROTTLED_RATE_LIMIT,
    providers: [
      CommandOutputRouter,
      SessionMiddleware,
      DrainStateService,
      {
        provide: HostDrainHook,
        useFactory: (drain: DrainStateService) => new HostDrainHook(drain),
        inject: [DrainStateService],
      },
      { provide: COMMAND_OUTPUT_BUS, useValue: bus },
      {
        provide: SessionsService,
        useValue: {
          requireOwnedSession: async ({ userId }: { userId: string }) => {
            if (userId !== 'user-a') throw new Error('not yours')
            return {}
          },
        },
      },
      {
        provide: CommandOutputService,
        useFactory: (sessions: SessionsService, drain: DrainStateService) =>
          new CommandOutputService(sessions, drain, bus),
        inject: [SessionsService, DrainStateService],
      },
      {
        provide: SESSION_VERIFIER,
        useValue: {
          async verify(req: { headers: { authorization?: string } }) {
            const user = /^Bearer (user-\w+)$/.exec(req.headers.authorization ?? '')?.[1]
            return user === undefined ? null : { userId: user, sessionId: 'ses', email: '' }
          },
        },
      },
    ],
  })

const open: EventSource[] = []

const watchAs = (args: { origin: string; token: string }) => {
  const frames: CommandOutputFrame[] = []
  const refusals: string[] = []
  const input = encodeURIComponent(JSON.stringify(CALL))
  const source = new EventSource(`${args.origin}/v1/trpc/commandOutput.watch?input=${input}`, {
    fetch: (url, init) =>
      fetch(url, {
        ...init,
        headers: { ...init.headers, authorization: `Bearer ${args.token}` },
      }),
  })
  source.addEventListener('message', (event) => frames.push(JSON.parse(event.data)))
  source.addEventListener('serialized-error', (event) => refusals.push(String(event.data)))
  source.addEventListener('error', (event) => {
    if (event.code !== undefined) refusals.push(String(event.code))
  })
  open.push(source)
  return { frames, refusals }
}

const until = async (check: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    if (check()) return
    await Bun.sleep(5)
  }
  throw new Error('timed out')
}

const originOf = async (app: NestExpressApplication): Promise<string> => {
  await app.listen(0, '127.0.0.1')
  return (await app.getUrl()).replace('[::1]', '127.0.0.1')
}

afterEach(() => {
  for (const source of open.splice(0)) source.close()
})

describe('commandOutput.watch over HTTP', () => {
  it('streams a running command and lets the api stop while a row is open', async () => {
    const bus = localBusOf()
    const tail = commandOutputRelayOf(bus).open({ ...CALL, epoch: 1 })
    tail.push('before\n')
    const app = await appOf(bus)
    const { frames } = watchAs({ origin: await originOf(app), token: 'user-a' })
    await until(() => frames.length === 1)
    tail.push('after\n')
    await until(() => frames.length === 2)
    expect(frames.map((frame) => frame.text)).toEqual(['before\n', 'after\n'])
    const closed = app.close().then(() => 'closed')
    expect(await Promise.race([closed, Bun.sleep(3_000).then(() => 'held open')])).toBe('closed')
  })

  it('sends nothing to another user or to a caller that is not signed in', async () => {
    const bus = localBusOf()
    commandOutputRelayOf(bus)
      .open({ ...CALL, epoch: 1 })
      .push('secret\n')
    const app = await appOf(bus)
    const origin = await originOf(app)
    const stranger = watchAs({ origin, token: 'user-b' })
    const anonymous = watchAs({ origin, token: 'nobody' })
    await until(() => stranger.refusals.length > 0 && anonymous.refusals.length > 0)
    expect([...stranger.frames, ...anonymous.frames]).toEqual([])
    for (const source of open.splice(0)) source.close()
    await app.close()
  })
})
