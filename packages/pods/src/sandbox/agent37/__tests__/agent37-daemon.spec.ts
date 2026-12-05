import { describe, expect, it } from 'bun:test'

import { agent37BundleVersionOf, waitForAgent37Daemon } from '../agent37-daemon'
import { bundleOf, clientOf } from './agent37-daemon.fixtures'

describe('agent37BundleVersionOf', () => {
  it('hashes the bundle the api serves, which the sandbox boot loop recomputes', async () => {
    const bundle = bundleOf()
    try {
      expect(await agent37BundleVersionOf(bundle.path)).toBe(bundle.version)
    } finally {
      bundle.cleanup()
    }
  })
})

describe('waitForAgent37Daemon', () => {
  it('returns once the port URL reports the bundle version, with no exec', async () => {
    const bundle = bundleOf()
    try {
      const { client, execs, probes } = clientOf({
        versions: () => ({ status: 200, body: `${bundle.version}\n` }),
      })
      await waitForAgent37Daemon({
        client,
        instanceId: 'inst-1',
        want: { version: bundle.version, url: 'https://api/agent/daemon/bundle' },
        token: 'daemon-token',
        budgetMs: 10_000,
      })
      expect(execs).toHaveLength(0)
      expect(probes).toEqual([{ id: 'inst-1', port: 47300, path: '/version' }])
    } finally {
      bundle.cleanup()
    }
  })

  it('asks a mismatched daemon to restart and waits for the new version', async () => {
    const bundle = bundleOf()
    try {
      let restarted = false
      const { client, execs, probes } = clientOf({
        versions: (probe) => {
          if (probe.method === 'POST') {
            restarted = true
            return { status: 202, body: 'restarting' }
          }
          return restarted
            ? { status: 200, body: bundle.version }
            : { status: 200, body: 'atlas-daemon' }
        },
      })
      await waitForAgent37Daemon({
        client,
        instanceId: 'inst-1',
        want: { version: bundle.version, url: 'https://api/agent/daemon/bundle' },
        token: 'daemon-token',
        budgetMs: 10_000,
      })
      expect(execs).toHaveLength(0)
      expect(probes[1]).toEqual({
        id: 'inst-1',
        port: 47300,
        path: '/restart',
        method: 'POST',
        authorization: 'Bearer daemon-token',
        body: JSON.stringify({
          bundleUrl: 'https://api/agent/daemon/bundle',
          bundleVersion: bundle.version,
        }),
      })
    } finally {
      bundle.cleanup()
    }
  })

  it('asks for a repair once when nothing answers, and resets the deadline when it repaired', async () => {
    const bundle = bundleOf()
    try {
      const { client } = clientOf({ versions: () => ({ status: 0, body: '' }) })
      let repairs = 0
      await expect(
        waitForAgent37Daemon({
          client,
          instanceId: 'inst-1',
          want: { version: bundle.version, url: 'https://api/agent/daemon/bundle' },
          token: 'daemon-token',
          budgetMs: 50,
          pollMs: 5,
          repairAfterMs: 0,
          repair: async () => {
            repairs += 1
            return true
          },
        }),
      ).rejects.toThrow('last version "none"')
      expect(repairs).toBe(1)
    } finally {
      bundle.cleanup()
    }
  })

  it('fails with the version it last saw when the daemon never catches up', async () => {
    const { client } = clientOf({ versions: () => ({ status: 200, body: 'atlas-daemon' }) })
    await expect(
      waitForAgent37Daemon({
        client,
        instanceId: 'inst-1',
        want: { version: 'expected', url: 'https://api/agent/daemon/bundle' },
        token: 'daemon-token',
        budgetMs: 250,
      }),
    ).rejects.toThrow('last version "atlas-daemon"')
  })
})
