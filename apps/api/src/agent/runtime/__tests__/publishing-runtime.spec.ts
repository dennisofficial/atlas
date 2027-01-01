import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { EPublisher, toThreadId } from '@dltech/atlas-core'
import { fakeBotGithub, type FakeBotGithub } from '@dltech/atlas-github/testing'
import { systemTimers } from '@dltech/atlas-host'

import { sourceFor, unusedTokens } from '../../__tests__/e2e-support'
import type { ConfigSource } from '../../config/agent-host-config'
import { LocalSandboxProvider } from '../../testing/local-sandbox-provider'
import { createSessionRuntimeFactory } from '../session-runtime-factory'
import { sentinelsOf, stateDirOf } from '../workspace-state'

const SECRET = 'publishing-runtime-secret'

const materializedWorkspace = (): string => {
  const launchDirectory = join(mkdtempSync(join(tmpdir(), 'atlas-publishing-')), 'widgets')
  const stateDir = stateDirOf(launchDirectory)
  mkdirSync(launchDirectory, { recursive: true })
  mkdirSync(stateDir, { recursive: true })
  writeFileSync(sentinelsOf(stateDir).materialized, '')
  return launchDirectory
}

const configFor = (publisher: EPublisher): ConfigSource => {
  const base = sourceFor()
  return {
    models: base.models,
    read: async (args) => ({
      ...(await base.read(args)),
      publisher,
      workspace: {
        remoteUrl: 'https://github.com/acme/widgets.git',
        baseBranch: null,
        additionalRepos: [],
        setupScript: '',
      },
    }),
  }
}

let github: FakeBotGithub
let sandbox: LocalSandboxProvider
let signingReads = 0
let connected = true
let whilePreparing: (() => Promise<void>) | undefined

beforeEach(() => {
  github = fakeBotGithub()
  sandbox = new LocalSandboxProvider({ daemonSecret: SECRET })
  signingReads = 0
  connected = true
  whilePreparing = undefined
})

afterEach(async () => {
  github.restore()
  await sandbox.stopAll()
})

const runtimeFor = async (publisher: EPublisher) => {
  const factory = createSessionRuntimeFactory({
    config: configFor(publisher),
    tokens: unusedTokens(),
    github: { read: async () => (connected ? github.userToken : null) },
    signingKey: {
      read: async () => {
        signingReads += 1
        return null
      },
    },
    bot: github.bot,
    projectFiles: {
      read: async () => {
        await whilePreparing?.()
        return []
      },
    },
    envSecrets: {
      read: async () => ({
        env: { GH_TOKEN: 'secret-gh', OTHER: 'kept' },
        names: ['GH_TOKEN', 'OTHER'],
      }),
    },
    githubFetch: (async () =>
      Response.json({ id: 7, login: 'operator' })) as unknown as typeof fetch,
    sandbox,
    daemonSecret: SECRET,
    timers: { now: () => Date.now(), ...systemTimers },
    modelFor: () => new ScriptedModel([]),
    launchDirectory: materializedWorkspace(),
    setupDeadlineMs: 60_000,
  })
  return await factory({
    sessionId: 'publishing-session',
    podSessionId: 'publishing-session',
    threadId: toThreadId('publishing-thread'),
    epoch: 1,
    signal: new AbortController().signal,
  })
}

describe('a bot session', () => {
  it('gives the pod the installation token and the bot identity, and no signing key', async () => {
    const runtime = await runtimeFor(EPublisher.AtlasBot)

    expect(await runtime.prepare()).toMatchObject({ ok: true })
    const env = (await runtime.env?.()) ?? {}

    expect(env['GH_TOKEN']).toBe('inst-1')
    expect(env['OTHER']).toBe('kept')
    expect(Object.values(env)).toContain('atlas-by-dl[bot]')
    expect(Object.values(env)).not.toContain('commit.gpgsign')
    expect(signingReads).toBe(0)
    expect(await runtime.bot?.access({ repo: 'acme/widgets' })).toMatchObject({ ok: true })
    await runtime.stop()
  }, 60_000)

  it('takes the token back from the shell when the owner disconnects GitHub', async () => {
    const runtime = await runtimeFor(EPublisher.AtlasBot)
    await runtime.prepare()

    connected = false
    const env = (await runtime.env?.()) ?? {}

    expect(env['GH_TOKEN']).toBeUndefined()
    expect(env['ATLAS_GITHUB_REFUSAL']).toContain('no GitHub connection')
    await runtime.stop()
  }, 60_000)

  it('clears the shell at once when publish_branch is refused, even if GitHub then goes away', async () => {
    const runtime = await runtimeFor(EPublisher.AtlasBot)
    await runtime.prepare()
    github.repos['acme/widgets'] = { id: 1, installation: 11, push: false }

    expect(await runtime.bot?.access({ repo: 'acme/widgets' })).toMatchObject({ ok: false })
    github.outage = true
    const env = (await runtime.env?.()) ?? {}

    expect(env['GH_TOKEN']).toBeUndefined()
    expect(env['ATLAS_GITHUB_REFUSAL']).toContain('no push access to acme/widgets')
    expect(github.revoked).toContain('inst-1')
    await runtime.stop()
  }, 60_000)

  it('does not put back a token that was refused while the workspace was being prepared', async () => {
    const runtime = await runtimeFor(EPublisher.AtlasBot)
    whilePreparing = async () => {
      connected = false
      await runtime.env?.()
      connected = true
      github.outage = true
    }

    await runtime.prepare()
    const env = (await runtime.env?.()) ?? {}

    expect(github.revoked).toEqual(['inst-1'])
    expect(env['GH_TOKEN']).toBeUndefined()
    expect(env['ATLAS_GITHUB_REFUSAL']).toContain('no GitHub connection')
    await runtime.stop()
  }, 60_000)

  it('fails to prepare with the refusal and hands the pod no other token', async () => {
    github.repos['acme/widgets'] = { id: 1, installation: null, push: true }
    const runtime = await runtimeFor(EPublisher.AtlasBot)

    expect(await runtime.prepare()).toEqual({
      ok: false,
      reason: expect.stringContaining('not installed on acme/widgets'),
    })
    const env = (await runtime.env?.()) ?? {}

    expect(env['GH_TOKEN']).toBeUndefined()
    expect(Object.values(env)).not.toContain(github.userToken)
    await runtime.stop()
  }, 60_000)
})

describe('an operator session', () => {
  it('keeps the operator token and offers no bot', async () => {
    const runtime = await runtimeFor(EPublisher.Operator)

    expect(await runtime.prepare()).toMatchObject({ ok: true })
    const env = (await runtime.env?.()) ?? {}

    expect(env['GH_TOKEN']).toBe(github.userToken)
    expect(runtime.bot).toBeUndefined()
    expect(github.mints).toEqual([])
    await runtime.stop()
  }, 60_000)
})
