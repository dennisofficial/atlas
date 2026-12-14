import { afterAll, describe, expect, it } from 'bun:test'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  DaemonFileSystemPort,
  DaemonProcessPort,
  RemoteCalls,
  systemTimers,
  webSocketConnector,
  type SetupLifecycle,
} from '@dltech/atlas-host'
import { daemonToken } from '@dltech/atlas-protocol/engine'

import {
  ESetupPhase,
  EWorkspaceStep,
  EWorkspaceStepState,
  type WorkspaceStepReport,
} from '@dltech/atlas-core'

import { CollectingLog } from '../../__tests__/e2e-support'
import { sandboxNameOf } from '@dltech/atlas-pods/sandbox/sandbox-names'
import { LocalSandboxProvider } from '../../testing/local-sandbox-provider'
import {
  ensureWorkspace,
  MATERIALIZED_SENTINEL,
  SETUP_INTERRUPTED_REASON,
  SETUP_SENTINEL,
  WORKSPACE_STATE_DIR,
} from '../workspace-setup'
import { SETUP_STARTED_MARKER } from '../workspace-state'

const SECRET = 'workspace-setup-secret'
const TOKEN = 'ghp_secret-token-xyz'

const sandbox = new LocalSandboxProvider({ daemonSecret: SECRET })

afterAll(async () => {
  await sandbox.stopAll()
})

const git = (args: string[], cwd: string): void => {
  const result = Bun.spawnSync(['git', ...args], { cwd })
  if (result.exitCode !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr.toString()}`)
  }
}

const makeRemote = (dir: string): string => {
  const src = join(dir, 'src')
  mkdirSync(src, { recursive: true })
  git(['init', '-b', 'main'], src)
  git(['config', 'user.email', 'test@example.com'], src)
  git(['config', 'user.name', 'Test'], src)
  writeFileSync(join(src, 'hello.txt'), 'hello from the repo\n')
  git(['add', '.'], src)
  git(['commit', '-m', 'init'], src)
  const bare = join(dir, 'repo.git')
  git(['clone', '--bare', src, bare], dir)
  return `file://${bare}`
}

const openPorts = async (args: { sessionId: string }) => {
  const endpoint = await sandbox.wake({
    target: {
      sandboxSessionId: args.sessionId,
      credentials: { apiKey: 'test-key' },
    },
    signal: new AbortController().signal,
  })
  const calls = new RemoteCalls({
    sessionId: args.sessionId,
    token: daemonToken({ secret: SECRET, sandboxName: sandboxNameOf(args.sessionId) }),
    connector: async () => webSocketConnector({ url: endpoint.url }),
    timers: systemTimers,
    onFenced: () => {},
  })
  calls.open({ epoch: 1 })
  await calls.ready()
  return {
    calls,
    processes: new DaemonProcessPort({ calls }),
    files: new DaemonFileSystemPort({ calls }),
  }
}

const setupFor = async (args: {
  sessionId: string
  calls: RemoteCalls
  processes: DaemonProcessPort
  files: DaemonFileSystemPort
  workspace: {
    remoteUrl: string | null
    baseBranch: string | null
    additionalRepos: { repo: string; branch?: string }[]
    setupScript: string
  }
  githubToken?: string | null
  launchDirectory: string
  log?: CollectingLog
  onStep?: ((step: WorkspaceStepReport) => void) | undefined
}) => {
  const setups: FinishedSetup[] = []
  let finish: () => void = () => {}
  const settled = new Promise<void>((resolve) => {
    finish = resolve
  })
  const result = await ensureWorkspace({
    calls: args.calls,
    processes: args.processes,
    files: args.files,
    workspace: args.workspace,
    githubToken: args.githubToken ?? null,
    launchDirectory: args.launchDirectory,
    sandboxName: sandboxNameOf(args.sessionId),
    ...(args.log === undefined ? {} : { log: args.log }),
    ...(args.onStep === undefined ? {} : { onStep: args.onStep }),
    onSetup: (lifecycle) => {
      if (lifecycle.phase === ESetupPhase.Finished) {
        setups.push(lifecycle)
        finish()
      }
    },
  })
  return { result, setups, settled }
}

const filesUnder = (dir: string): string[] => {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
}

const daemonHomeFiles = (): string[] =>
  readdirSync(tmpdir())
    .filter((entry) => entry.startsWith('atlas-api-agent-local-'))
    .flatMap((entry) => filesUnder(join(tmpdir(), entry, 'daemon')))

type FinishedSetup = Extract<SetupLifecycle, { phase: ESetupPhase.Finished }>

const settledOf = async (setups: readonly FinishedSetup[]): Promise<FinishedSetup> => {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    const finished = setups.find((lifecycle) => lifecycle.phase === ESetupPhase.Finished)
    if (finished !== undefined) return finished
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('timed out waiting for the setup script to finish')
}

const waitFor = async (want: () => boolean): Promise<void> => {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (want()) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('timed out waiting for a condition')
}

describe('ensureWorkspace', () => {
  it('clones once per disk and runs the setup script once', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-setup-'))
    const remoteUrl = makeRemote(root)
    const launchDirectory = join(root, 'workspace')
    const { calls, processes, files } = await openPorts({ sessionId: 'setup-session-1' })
    const workspace = {
      remoteUrl,
      baseBranch: null,
      additionalRepos: [],
      setupScript: 'echo ran >> setup-ran.txt',
    }

    const first = await setupFor({
      sessionId: 'setup-session-1',
      calls,
      processes,
      files,
      workspace,
      launchDirectory,
    })
    await first.settled

    const stateDir = join(root, WORKSPACE_STATE_DIR)
    expect(await files.readFile({ path: join(launchDirectory, 'hello.txt') })).toBe(
      'hello from the repo\n',
    )
    expect(await files.readFile({ path: join(stateDir, MATERIALIZED_SENTINEL) })).toContain('at')
    expect(await files.readFile({ path: join(launchDirectory, 'setup-ran.txt') })).toBe('ran\n')

    await setupFor({
      sessionId: 'setup-session-1',
      calls,
      processes,
      files,
      workspace,
      launchDirectory,
    })

    expect(await files.readFile({ path: join(launchDirectory, 'setup-ran.txt') })).toBe('ran\n')
    calls.close()
  }, 60_000)

  it('clones again when the materialized sentinel outlives its directory', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-stale-sentinel-'))
    const remoteUrl = makeRemote(root)
    const launchDirectory = join(root, 'comp-neo')
    const { calls, processes, files } = await openPorts({ sessionId: 'setup-session-stale' })
    const workspace = {
      remoteUrl,
      baseBranch: null,
      additionalRepos: [],
      setupScript: 'echo ran >> setup-ran.txt',
    }
    const args = {
      sessionId: 'setup-session-stale',
      calls,
      processes,
      files,
      workspace,
      launchDirectory,
    }

    const first = await setupFor(args)
    await first.settled
    await files.removeFile({ path: launchDirectory })

    await setupFor(args)

    expect(await files.readFile({ path: join(launchDirectory, 'hello.txt') })).toBe(
      'hello from the repo\n',
    )
    expect(
      await files.readFile({ path: join(root, WORKSPACE_STATE_DIR, MATERIALIZED_SENTINEL) }),
    ).toContain('at')
    expect(existsSync(join(launchDirectory, 'setup-ran.txt'))).toBe(false)
    calls.close()
  }, 60_000)

  it('reports ok after a clean clone and setup', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-ok-'))
    const launchDirectory = join(root, 'workspace')
    const { calls, processes, files } = await openPorts({ sessionId: 'setup-session-ok' })
    const { result } = await setupFor({
      sessionId: 'setup-session-ok',
      calls,
      processes,
      files,
      workspace: {
        remoteUrl: makeRemote(root),
        baseBranch: null,
        additionalRepos: [],
        setupScript: 'true',
      },
      launchDirectory,
    })
    expect(result).toEqual({ ok: true, bases: [{ repoPath: launchDirectory, base: 'main' }] })
    calls.close()
  }, 60_000)

  it('reports a failing setup script in the background with its command and output tail', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-badsetup-'))
    const launchDirectory = join(root, 'workspace')
    const { calls, processes, files } = await openPorts({ sessionId: 'setup-session-bad' })
    const { result, setups } = await setupFor({
      sessionId: 'setup-session-bad',
      calls,
      processes,
      files,
      workspace: {
        remoteUrl: null,
        baseBranch: null,
        additionalRepos: [],
        setupScript: 'echo installing; echo boom-marker >&2; exit 3',
      },
      launchDirectory,
    })
    expect(result).toEqual({ ok: true })
    const finished = await settledOf(setups)
    expect(finished).toMatchObject({ phase: ESetupPhase.Finished, ok: false })
    expect(finished.script).toContain('exit 3')
    expect(finished.output).toContain('boom-marker')
    expect(existsSync(join(root, WORKSPACE_STATE_DIR, SETUP_SENTINEL))).toBe(false)
    calls.close()
  }, 60_000)

  it('warns about a failing clone without the github token and retries it next time', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-badclone-'))
    const launchDirectory = join(root, 'workspace')
    const { calls, processes, files } = await openPorts({ sessionId: 'setup-session-clone' })
    const workspace = {
      remoteUrl: `file://${join(root, 'missing.git')}`,
      baseBranch: null,
      additionalRepos: [],
      setupScript: '',
    }
    const { result: failed } = await setupFor({
      sessionId: 'setup-session-clone',
      calls,
      processes,
      files,
      workspace,
      githubToken: TOKEN,
      launchDirectory,
    })
    expect(failed.ok).toBe(true)
    const warnings = failed.ok ? (failed.warnings ?? []) : []
    expect(warnings.join('\n')).toContain('workspace clone failed')
    expect(warnings.join('\n')).not.toContain(TOKEN)
    const remoteUrl = makeRemote(root)
    const { result: retried } = await setupFor({
      sessionId: 'setup-session-clone',
      calls,
      processes,
      files,
      workspace: { ...workspace, remoteUrl },
      launchDirectory,
    })
    expect(retried).toEqual({
      ok: true,
      bases: [{ repoPath: launchDirectory, base: 'main' }],
    })
    expect(await files.readFile({ path: join(launchDirectory, 'hello.txt') })).toBe(
      'hello from the repo\n',
    )
    calls.close()
  }, 60_000)

  it('warns once and still materializes the workspace when an additional clone fails', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-extra-'))
    const launchDirectory = join(root, 'workspace')
    const { calls, processes, files } = await openPorts({ sessionId: 'setup-session-extra' })
    const workspace = {
      remoteUrl: makeRemote(root),
      baseBranch: null,
      additionalRepos: [{ repo: 'nobody/missing-extra' }],
      setupScript: '',
    }
    const run = () =>
      setupFor({
        sessionId: 'setup-session-extra',
        calls,
        processes,
        files,
        workspace,
        launchDirectory,
      })

    const { result: failed } = await run()
    expect(failed.ok).toBe(true)
    const warned = failed.ok ? (failed.warnings ?? []).join('\n') : ''
    expect(warned).toContain('additional repo nobody/missing-extra clone failed')
    expect(existsSync(join(root, WORKSPACE_STATE_DIR, MATERIALIZED_SENTINEL))).toBe(true)
    writeFileSync(join(launchDirectory, 'marker.txt'), 'primary stays\n')

    const { result: retried } = await run()
    expect(retried.ok && (retried.warnings ?? []).length === 0).toBe(true)
    expect(readFileSync(join(launchDirectory, 'marker.txt'), 'utf8')).toBe('primary stays\n')
    calls.close()
  }, 60_000)

  it('never lets the github token reach the log or outlive the setup', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-scrub-'))
    const launchDirectory = join(root, 'workspace')
    const log = new CollectingLog()
    const { calls, processes, files } = await openPorts({ sessionId: 'setup-session-2' })

    await setupFor({
      sessionId: 'setup-session-2',
      calls,
      processes,
      files,
      workspace: {
        remoteUrl: 'https://127.0.0.1:9/nope/nope.git',
        baseBranch: null,
        additionalRepos: [],
        setupScript: '',
      },
      githubToken: TOKEN,
      launchDirectory,
      log,
    })

    expect(log.entries.length).toBeGreaterThan(0)
    for (const entry of log.entries) {
      expect(JSON.stringify(entry)).not.toContain(TOKEN)
    }
    expect(existsSync(join(root, WORKSPACE_STATE_DIR, 'github-token'))).toBe(false)
    for (const file of daemonHomeFiles()) {
      expect(readFileSync(file, 'utf8').includes(TOKEN)).toBe(false)
    }
    calls.close()
  }, 60_000)

  it('sweeps a stale staging dir and keeps one another prepare is still cloning into', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-staging-'))
    const remoteUrl = makeRemote(root)
    const launchDirectory = join(root, 'workspace')
    const stale = join(root, '.atlas-workspace-staging')
    const live = join(root, '.atlas-workspace-staging-live1234')
    mkdirSync(stale, { recursive: true })
    writeFileSync(join(stale, 'junk.txt'), 'interrupted clone\n')
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60_000)
    utimesSync(stale, twoHoursAgo, twoHoursAgo)
    mkdirSync(live)
    writeFileSync(join(live, 'pack.tmp'), 'clone in flight\n')
    const { calls, processes, files } = await openPorts({ sessionId: 'setup-session-3' })

    await setupFor({
      sessionId: 'setup-session-3',
      calls,
      processes,
      files,
      workspace: { remoteUrl, baseBranch: null, additionalRepos: [], setupScript: '' },
      launchDirectory,
    })

    expect(await files.readFile({ path: join(launchDirectory, 'hello.txt') })).toBe(
      'hello from the repo\n',
    )
    expect(existsSync(stale)).toBe(false)
    expect(readdirSync(root).filter((name) => name.startsWith('.atlas-workspace-staging'))).toEqual(
      ['.atlas-workspace-staging-live1234'],
    )
    calls.close()
  }, 60_000)

  it('leaves a pre-populated unmaterialized workspace untouched', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-prepopulated-'))
    const remoteUrl = makeRemote(root)
    const launchDirectory = join(root, 'workspace')
    mkdirSync(launchDirectory)
    writeFileSync(join(launchDirectory, 'keep.txt'), 'user data\n')
    const log = new CollectingLog()
    const { calls, processes, files } = await openPorts({ sessionId: 'setup-session-4' })

    await setupFor({
      sessionId: 'setup-session-4',
      calls,
      processes,
      files,
      workspace: {
        remoteUrl,
        baseBranch: null,
        additionalRepos: [],
        setupScript: 'echo ran >> setup-ran.txt',
      },
      launchDirectory,
      log,
    })

    expect(readFileSync(join(launchDirectory, 'keep.txt'), 'utf8')).toBe('user data\n')
    expect(existsSync(join(launchDirectory, 'hello.txt'))).toBe(false)
    expect(existsSync(join(launchDirectory, 'setup-ran.txt'))).toBe(false)
    expect(existsSync(join(root, WORKSPACE_STATE_DIR, MATERIALIZED_SENTINEL))).toBe(false)
    expect(log.dump('prepopulated')).toContain('not empty')
    calls.close()
  }, 60_000)

  it('runs the setup script for a repo-less project and records it in disk state', async () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-repoless-'))
    const launchDirectory = join(root, 'workspace')
    const { calls, processes, files } = await openPorts({ sessionId: 'setup-session-5' })

    const { settled } = await setupFor({
      sessionId: 'setup-session-5',
      calls,
      processes,
      files,
      workspace: {
        remoteUrl: null,
        baseBranch: null,
        additionalRepos: [],
        setupScript: 'echo provisioned >> out.txt',
      },
      launchDirectory,
    })
    await settled

    expect(await files.readFile({ path: join(launchDirectory, 'out.txt') })).toBe('provisioned\n')
    const stateDir = join(root, WORKSPACE_STATE_DIR)
    expect(existsSync(join(stateDir, MATERIALIZED_SENTINEL))).toBe(true)
    expect(existsSync(join(stateDir, SETUP_SENTINEL))).toBe(true)
    expect(existsSync(join(launchDirectory, '.git'))).toBe(false)
    calls.close()
  }, 60_000)

  it('attaches a replacement host to the running setup script instead of starting it again', async () => {
    const sessionId = 'setup-session-6'
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-attach-'))
    const remoteUrl = makeRemote(root)
    const launchDirectory = join(root, 'workspace')
    const workspace = {
      remoteUrl,
      baseBranch: null,
      additionalRepos: [],
      setupScript: 'echo started >> progress.txt && sleep 3 && echo ran >> setup-ran.txt',
    }
    const hostA = await openPorts({ sessionId })

    const dropped = setupFor({
      sessionId,
      calls: hostA.calls,
      processes: hostA.processes,
      files: hostA.files,
      workspace,
      launchDirectory,
    }).catch(() => undefined)
    await waitFor(() => existsSync(join(launchDirectory, 'progress.txt')))
    hostA.calls.close()

    const hostB = await openPorts({ sessionId })
    const second = await setupFor({
      sessionId,
      calls: hostB.calls,
      processes: hostB.processes,
      files: hostB.files,
      workspace,
      launchDirectory,
    })
    await second.settled
    await dropped

    expect(await hostB.files.readFile({ path: join(launchDirectory, 'setup-ran.txt') })).toBe(
      'ran\n',
    )
    expect(existsSync(join(root, WORKSPACE_STATE_DIR, SETUP_SENTINEL))).toBe(true)
    hostB.calls.close()
  }, 90_000)
})

describe('a setup script left running by an earlier host', () => {
  const CREDENTIALS = {
    apiKey: 'test-key',
  } as const

  const startThenDrop = async (args: {
    sessionId: string
    workspace: {
      remoteUrl: string | null
      baseBranch: string | null
      additionalRepos: { repo: string; branch?: string }[]
      setupScript: string
    }
    launchDirectory: string
  }): Promise<void> => {
    const host = await openPorts({ sessionId: args.sessionId })
    void setupFor({
      sessionId: args.sessionId,
      calls: host.calls,
      processes: host.processes,
      files: host.files,
      workspace: args.workspace,
      launchDirectory: args.launchDirectory,
    }).catch(() => undefined)
    await waitFor(() => existsSync(join(args.launchDirectory, 'progress.txt')))
    host.calls.close()
  }

  it('re-joins it on the replacement host and records the real end, with its output', async () => {
    const sessionId = 'setup-session-resume'
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-resume-'))
    const launchDirectory = join(root, 'workspace')
    const workspace = {
      remoteUrl: null,
      baseBranch: null,
      additionalRepos: [],
      setupScript:
        'echo started >> progress.txt && sleep 2 && echo ran >> setup-ran.txt && echo finished-marker',
    }
    await startThenDrop({ sessionId, workspace, launchDirectory })

    const hostB = await openPorts({ sessionId })
    const steps: WorkspaceStepReport[] = []
    const second = await setupFor({
      sessionId,
      calls: hostB.calls,
      processes: hostB.processes,
      files: hostB.files,
      workspace,
      launchDirectory,
      onStep: (step) => steps.push(step),
    })
    const finished = await settledOf(second.setups)

    expect(finished).toMatchObject({ phase: ESetupPhase.Finished, ok: true })
    expect(finished.output).toContain('finished-marker')
    expect(await hostB.files.readFile({ path: join(launchDirectory, 'setup-ran.txt') })).toBe(
      'ran\n',
    )
    expect(existsSync(join(root, WORKSPACE_STATE_DIR, SETUP_SENTINEL))).toBe(true)
    const setup = steps.filter((step) => step.step === EWorkspaceStep.Setup)
    expect(setup.some((step) => step.state === EWorkspaceStepState.Started)).toBe(false)
    expect(setup.at(-1)).toMatchObject({
      state: EWorkspaceStepState.Done,
      command: workspace.setupScript,
    })
    expect(setup.at(-1)?.output).toContain('finished-marker')
    hostB.calls.close()
  }, 90_000)

  it('records the failure of the resumed script, with its output tail', async () => {
    const sessionId = 'setup-session-resume-bad'
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-resume-bad-'))
    const launchDirectory = join(root, 'workspace')
    const workspace = {
      remoteUrl: null,
      baseBranch: null,
      additionalRepos: [],
      setupScript: 'echo started >> progress.txt && sleep 2 && echo boom-marker >&2 && exit 3',
    }
    await startThenDrop({ sessionId, workspace, launchDirectory })

    const hostB = await openPorts({ sessionId })
    const steps: WorkspaceStepReport[] = []
    const second = await setupFor({
      sessionId,
      calls: hostB.calls,
      processes: hostB.processes,
      files: hostB.files,
      workspace,
      launchDirectory,
      onStep: (step) => steps.push(step),
    })
    const finished = await settledOf(second.setups)

    expect(finished).toMatchObject({ phase: ESetupPhase.Finished, ok: false })
    expect(finished.output).toContain('boom-marker')
    expect(steps.at(-1)).toMatchObject({
      step: EWorkspaceStep.Setup,
      state: EWorkspaceStepState.Failed,
      command: workspace.setupScript,
    })
    expect(steps.at(-1)?.output).toContain('boom-marker')
    expect(existsSync(join(root, WORKSPACE_STATE_DIR, SETUP_SENTINEL))).toBe(false)
    hostB.calls.close()
  }, 90_000)

  it('reports it interrupted, and runs nothing, when the restarted sandbox no longer holds it', async () => {
    const sessionId = 'setup-session-lost'
    const root = mkdtempSync(join(tmpdir(), 'atlas-workspace-lost-'))
    const launchDirectory = join(root, 'workspace')
    const stateDir = join(root, WORKSPACE_STATE_DIR)
    const workspace = {
      remoteUrl: null,
      baseBranch: null,
      additionalRepos: [],
      setupScript: 'echo started >> progress.txt && sleep 20 && echo ran >> setup-ran.txt',
    }
    await startThenDrop({ sessionId, workspace, launchDirectory })
    expect(existsSync(join(stateDir, SETUP_STARTED_MARKER))).toBe(true)

    await sandbox.stop({ target: { sandboxSessionId: sessionId, credentials: CREDENTIALS } })
    const hostB = await openPorts({ sessionId })
    const steps: WorkspaceStepReport[] = []
    const second = await setupFor({
      sessionId,
      calls: hostB.calls,
      processes: hostB.processes,
      files: hostB.files,
      workspace,
      launchDirectory,
      onStep: (step) => steps.push(step),
    })
    const finished = await settledOf(second.setups)

    expect(finished).toMatchObject({ phase: ESetupPhase.Finished, ok: false })
    expect(steps.at(-1)).toMatchObject({
      step: EWorkspaceStep.Setup,
      state: EWorkspaceStepState.Interrupted,
      reason: SETUP_INTERRUPTED_REASON,
    })
    expect(existsSync(join(launchDirectory, 'setup-ran.txt'))).toBe(false)
    expect(existsSync(join(stateDir, SETUP_SENTINEL))).toBe(false)
    expect(existsSync(join(stateDir, SETUP_STARTED_MARKER))).toBe(true)
    hostB.calls.close()
  }, 90_000)
})
