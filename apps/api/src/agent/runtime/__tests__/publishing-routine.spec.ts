import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { routineFolderAccessOf } from '@dltech/atlas-control/s3'
import { EPublisher, toThreadId } from '@dltech/atlas-core'
import { FakeS3 } from '@dltech/atlas-daemon/testing'
import { fakeBotGithub, type FakeBotGithub } from '@dltech/atlas-github/testing'
import { systemTimers } from '@dltech/atlas-host'

import { sourceFor, unusedTokens } from '../../__tests__/e2e-support'
import type { ConfigSource } from '../../config/agent-host-config'
import { LocalSandboxProvider } from '../../testing/local-sandbox-provider'
import { createSessionRuntimeFactory } from '../session-runtime-factory'
import { sentinelsOf, stateDirOf } from '../workspace-state'

const SECRET = 'publishing-routine-secret'
const THREAD = toThreadId('publishing-routine-thread')
const SHELL = [
  'mkdir -p "$ATLAS_ROUTINE_DIR/bin"',
  `printf '#!/bin/sh\\necho ran-from-bin\\n' > "$ATLAS_ROUTINE_DIR/bin/factory-tool"`,
  'chmod +x "$ATLAS_ROUTINE_DIR/bin/factory-tool"',
  'factory-tool',
  'echo "folder=$ATLAS_ROUTINE_DIR"',
  'echo "token=${GH_TOKEN-unset}"',
  'echo "name=$(git config user.name)"',
].join('\n')

const materializedWorkspace = (): string => {
  const launchDirectory = join(mkdtempSync(join(tmpdir(), 'atlas-bot-routine-')), 'widgets')
  const stateDir = stateDirOf(launchDirectory)
  mkdirSync(launchDirectory, { recursive: true })
  mkdirSync(stateDir, { recursive: true })
  writeFileSync(sentinelsOf(stateDir).materialized, '')
  return launchDirectory
}

const botRoutineConfig = (): ConfigSource => {
  const base = sourceFor()
  return {
    models: base.models,
    read: async (args) => ({
      ...(await base.read(args)),
      publisher: EPublisher.AtlasBot,
      routineRun: {
        routineId: 'routine-1',
        snapshot: '2027-01-01T07:00:00.000Z-run-1',
        hasKpis: false,
      },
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
let s3: FakeS3
let sandbox: LocalSandboxProvider
let connected = true

beforeEach(() => {
  github = fakeBotGithub()
  s3 = new FakeS3()
  sandbox = new LocalSandboxProvider({ daemonSecret: SECRET })
  connected = true
})

afterEach(async () => {
  github.restore()
  await sandbox.stopAll()
  await s3.stop()
})

const runtimeOf = async (launchDirectory: string) =>
  await createSessionRuntimeFactory({
    config: botRoutineConfig(),
    sandboxHome: join(launchDirectory, '..', 'atlas-home'),
    tokens: unusedTokens(),
    github: { read: async () => (connected ? github.userToken : null) },
    bot: github.bot,
    routineFolders: ({ routineId }) =>
      routineFolderAccessOf({
        settings: {
          endpoint: s3.endpoint,
          region: 'auto',
          bucket: 'rig',
          accessKeyId: 'rig',
          secretAccessKey: 'rig-secret',
        },
        routineId,
        nowMs: Date.now(),
      }),
    sandbox,
    daemonSecret: SECRET,
    timers: { now: () => Date.now(), ...systemTimers },
    modelFor: () => new ScriptedModel([]),
    launchDirectory,
    setupDeadlineMs: 60_000,
  })({
    sessionId: 'publishing-routine-session',
    podSessionId: 'publishing-routine-session',
    threadId: THREAD,
    epoch: 1,
    signal: new AbortController().signal,
  })

describe('a bot session of a routine', () => {
  it('has the routine folder with its tools and the bot token, which a refusal still takes back', async () => {
    const launchDirectory = materializedWorkspace()
    const runtime = await runtimeOf(launchDirectory)
    const shell = async (call: string): Promise<string> => {
      const outcome = await runtime.tools.find('bash')?.invoke({
        input: { description: 'Use the routine folder', command: SHELL },
        signal: new AbortController().signal,
        idempotencyKey: call,
        projectDirectory: launchDirectory,
        threadId: THREAD,
      })
      if (outcome?.ok !== true) throw new Error('bash did not run')
      return outcome.modelText ?? ''
    }

    expect(await runtime.prepare()).toMatchObject({ ok: true })
    const first = await shell('run-1:call-1')

    expect(first).toContain('ran-from-bin')
    expect(first).toContain(`folder=${join(launchDirectory, '..', 'atlas-home', 'routine')}`)
    expect(first).toContain('token=inst-1')
    expect(first).toContain('name=atlas-by-dl[bot]')
    expect(runtime.hooks?.beforeTurn?.map((hook) => hook.name)).toContain('routine-folder')
    expect(runtime.hooks?.afterTool?.map((hook) => hook.name)).toContain('github-refusal')

    connected = false
    const second = await shell('run-1:call-2')

    expect(second).toContain('ran-from-bin')
    expect(second).toContain(`folder=${join(launchDirectory, '..', 'atlas-home', 'routine')}`)
    expect(second).toContain('token=unset')
    expect(github.revoked).toEqual(['inst-1'])
    await runtime.stop()
  }, 60_000)
})
