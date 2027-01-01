import type { MacRelayRedis } from '../redis-port'
import { runFakeScript, type FakeKeys } from './fake-redis-scripts.fixture'

type Handler = (...args: never[]) => void

type Member = {
  channels: Set<string>
  handlers: Map<string, Handler[]>
}

export type RedisOp = { command: string; keys: readonly string[] }

type Rule = {
  match: (op: RedisOp) => boolean
  around: <T>(execute: () => T) => Promise<T>
}

export const fakeRedisHub = () => {
  const store = new Map<string, { value: string; ttlSeconds: number }>()
  const sets = new Map<string, Set<string>>()
  const members: Member[] = []
  const rules: Rule[] = []
  const held = new Map<string, (() => void)[]>()

  const emit = ({ member, event, args }: { member: Member; event: string; args: unknown[] }) => {
    for (const handler of member.handlers.get(event) ?? [])
      (handler as (...inner: unknown[]) => void)(...args)
  }

  const run = async <T>(op: RedisOp, execute: () => T): Promise<T> => {
    const rule = rules.find((each) => each.match(op))
    return rule === undefined ? execute() : await rule.around(execute)
  }

  const keys: FakeKeys = {
    read: (key) => store.get(key)?.value ?? null,
    write: (key, value, ttlSeconds) => {
      store.set(key, { value, ttlSeconds })
    },
    remove: (key) => {
      store.delete(key)
    },
    addMember: (key, member) => {
      sets.set(key, (sets.get(key) ?? new Set()).add(member))
    },
  }

  const client = (): MacRelayRedis => {
    const member: Member = { channels: new Set(), handlers: new Map() }
    members.push(member)
    const self: MacRelayRedis = {
      get: (key) => run({ command: 'get', keys: [key] }, () => keys.read(key)),
      set: (key, value, _mode, ttlSeconds) =>
        run({ command: 'set', keys: [key] }, () => {
          keys.write(key, value, ttlSeconds)
          return 'OK'
        }),
      eval: (script, numKeys, ...keysThenArgs) => {
        const named = keysThenArgs.slice(0, numKeys).map(String)
        const argv = keysThenArgs.slice(numKeys).map(String)
        return run({ command: 'eval', keys: named }, () =>
          runFakeScript({ redis: keys, script, keys: named, argv }),
        )
      },
      smembers: async (key) => [...(sets.get(key) ?? [])],
      publish: async (channel, message) => {
        const listening = members.filter((each) => each.channels.has(channel))
        for (const each of listening) {
          const deliver = () => emit({ member: each, event: 'message', args: [channel, message] })
          const queue = held.get(channel)
          if (queue === undefined) queueMicrotask(deliver)
          else queue.push(deliver)
        }
        return listening.length
      },
      subscribe: async (...channels) => {
        for (const channel of channels) member.channels.add(channel)
        return channels.length
      },
      unsubscribe: async (channel) => {
        member.channels.delete(channel)
        return 1
      },
      on: (event, listener) => {
        member.handlers.set(event, [...(member.handlers.get(event) ?? []), listener])
        return self
      },
      quit: async () => 'OK',
      disconnect: () => undefined,
    }
    return self
  }

  return {
    client,
    expire: (key: string): void => {
      store.delete(key)
    },
    ttlOf: (key: string): number | undefined => store.get(key)?.ttlSeconds,
    subscriptions: (): readonly string[] =>
      members.flatMap((member) =>
        [...member.channels].filter((channel) => channel.includes(':return:')),
      ),
    failWhen: (match: (op: RedisOp) => boolean): void => {
      rules.push({
        match,
        around: async () => {
          throw new Error('redis is down')
        },
      })
    },
    gate: ({ match, after }: { match: (op: RedisOp) => boolean; after?: boolean }) => {
      const reached = Promise.withResolvers<void>()
      const opened = Promise.withResolvers<void>()
      const rule: Rule = {
        match,
        around: async (execute) => {
          rules.splice(rules.indexOf(rule), 1)
          const early = after === true ? { value: execute() } : undefined
          reached.resolve()
          await opened.promise
          return early === undefined ? execute() : early.value
        },
      }
      rules.push(rule)
      return { reached: reached.promise, release: () => opened.resolve() }
    },
    hold: (channel: string) => {
      const queue: (() => void)[] = []
      held.set(channel, queue)
      return () => {
        held.delete(channel)
        for (const deliver of queue.splice(0)) deliver()
      }
    },
  }
}
