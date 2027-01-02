import { describe, expect, test } from 'bun:test'

import { harness, stdio, waitFor } from './runner.fixture'

const slowLogin = () => {
  const login = Promise.withResolvers<string>()
  return {
    host: harness({ path: () => login.promise }),
    finish: () => login.resolve('/usr/bin'),
  }
}

describe('a channel that is still opening', () => {
  test.each(['close', 'disconnected'] as const)(
    'is closed when %s arrives before it opened, and is never reported opened',
    async (how) => {
      const { host, finish } = slowLogin()
      host.runner.open({ channelId: 'a', server: stdio() })

      if (how === 'close') host.runner.close({ channelId: 'a' })
      else host.runner.disconnected()
      finish()
      await waitFor(() => (host.spawns[0]?.child.kills().length ?? 0) > 0)

      expect(host.spawns[0]?.child.kills()).toEqual(['SIGTERM'])
      expect(host.frames.filter((frame) => frame.type === 'opened')).toEqual([])
      expect(host.runner.active()).toEqual([])
      host.runner.stop()
    },
  )

  test('opens the same channel id again after a close that caught it opening', async () => {
    const { host, finish } = slowLogin()
    host.runner.open({ channelId: 'a', server: stdio() })
    host.runner.close({ channelId: 'a' })
    host.runner.open({ channelId: 'a', server: stdio() })
    finish()
    await waitFor(() => host.frames.some((frame) => frame.type === 'opened'))
    await Bun.sleep(20)

    expect(host.frames.filter((frame) => frame.type === 'opened')).toHaveLength(1)
    expect(host.runner.active()).toEqual(['a'])
    expect(host.spawns.map((spawn) => spawn.child.kills())).toEqual([['SIGTERM'], []])
    host.runner.stop()
  })
})
