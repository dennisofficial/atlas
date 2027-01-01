import type { MacRelayRedis } from '../redis-port'

type Handler = (...args: never[]) => void

type Member = {
  channels: Set<string>
  handlers: Map<string, Handler[]>
}

export const fakeRedisHub = () => {
  const store = new Map<string, { value: string; ttlSeconds: number }>()
  const sets = new Map<string, Set<string>>()
  const members: Member[] = []

  const emit = ({ member, event, args }: { member: Member; event: string; args: unknown[] }) => {
    for (const handler of member.handlers.get(event) ?? [])
      (handler as (...inner: unknown[]) => void)(...args)
  }

  const client = (): MacRelayRedis => {
    const member: Member = { channels: new Set(), handlers: new Map() }
    members.push(member)
    const self: MacRelayRedis = {
      get: async (key) => store.get(key)?.value ?? null,
      set: async (key, value, _mode, ttlSeconds) => {
        store.set(key, { value, ttlSeconds })
        return 'OK'
      },
      del: async (key) => (store.delete(key) ? 1 : 0),
      sadd: async (key, value) => {
        sets.set(key, (sets.get(key) ?? new Set()).add(value))
        return 1
      },
      smembers: async (key) => [...(sets.get(key) ?? [])],
      expire: async () => 1,
      publish: async (channel, message) => {
        const listening = members.filter((each) => each.channels.has(channel))
        for (const each of listening)
          queueMicrotask(() => emit({ member: each, event: 'message', args: [channel, message] }))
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
  }
}
