import { describe, expect, it } from 'bun:test'

import { ProcessPort, type ProcessHandle, type SpawnCommand } from '@dltech/atlas-core'

import { EProjectFileState } from '../project-files'
import {
  checkoutsOf,
  mountCheckoutFiles,
  mountProjectFiles,
  parseCheckouts,
} from '../workspace-mounts'
import { StubFileSystemPort } from './workspace-fakes'

const LAUNCH = '/atlas/workspaces/repo'
const WORKTREE = '/atlas/workspaces/repo/.atlas/worktrees/a'
const HOME = '/home/user'

const PORCELAIN = [
  `worktree ${LAUNCH}`,
  'HEAD aaaa',
  'branch refs/heads/main',
  '',
  `worktree ${WORKTREE}`,
  'HEAD bbbb',
  'branch refs/heads/a',
  '',
  '',
].join('\n')

const streamOf = (text: string): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start: (sink) => {
      if (text !== '') sink.enqueue(new TextEncoder().encode(text))
      sink.close()
    },
  })

class GitProcesses extends ProcessPort {
  readonly spawned: string[][] = []

  constructor(
    private readonly worktrees: { output: string; code?: number } = { output: PORCELAIN },
  ) {
    super()
  }

  override spawn(args: SpawnCommand): ProcessHandle {
    this.spawned.push([...args.cmd])
    const { code, stdout } = this.answer(args.cmd)
    return {
      stdout: streamOf(stdout),
      stderr: streamOf(''),
      exited: Promise.resolve(code),
      terminate: () => {},
    }
  }

  override which(): string | null {
    return null
  }

  private answer(cmd: readonly string[]): { code: number; stdout: string } {
    if (cmd[0] === 'sh' && cmd[2] === 'printf %s "$HOME"') return { code: 0, stdout: HOME }
    if (cmd.includes('worktree')) {
      return { code: this.worktrees.code ?? 0, stdout: this.worktrees.output }
    }
    if (cmd.includes('--is-inside-work-tree')) return { code: 0, stdout: 'true\n' }
    if (cmd.includes('--git-path')) return { code: 0, stdout: '.git/info/exclude\n' }
    if (cmd.includes('ls-files')) return { code: 0, stdout: '' }
    return { code: 1, stdout: '' }
  }
}

const REPOSITORY_MOUNT = { path: 'apps/api/.env.keys', contents: 'KEY=1', mode: 0o600 }
const HOME_MOUNT = { path: '~/notes.md', contents: 'note', mode: 0o600 }

describe('parseCheckouts', () => {
  it('reads every worktree of the repository', () => {
    expect(parseCheckouts({ output: PORCELAIN })).toEqual([LAUNCH, WORKTREE])
  })

  it('leaves out a bare or prunable worktree', () => {
    const output = [
      `worktree ${LAUNCH}`,
      'HEAD aaaa',
      'bare',
      '',
      `worktree ${WORKTREE}`,
      'HEAD bbbb',
      'prunable gitdir file points to non-existent location',
    ].join('\n')

    expect(parseCheckouts({ output })).toEqual([])
  })
})

describe('checkoutsOf', () => {
  it('asks git for the worktrees and starts with the launch directory', async () => {
    const processes = new GitProcesses()

    expect(await checkoutsOf({ processes, launchDirectory: LAUNCH })).toEqual([LAUNCH, WORKTREE])
    expect(processes.spawned).toEqual([['git', 'worktree', 'list', '--porcelain']])
  })

  it('falls back to the launch directory when git fails', async () => {
    const processes = new GitProcesses({ output: '', code: 128 })

    expect(await checkoutsOf({ processes, launchDirectory: LAUNCH })).toEqual([LAUNCH])
  })
})

describe('mountProjectFiles with worktrees', () => {
  it('starts home and checkout discovery together, in replay order', async () => {
    const processes = new GitProcesses()
    const mounting = mountProjectFiles({
      deps: { files: new StubFileSystemPort(), processes },
      mounts: [REPOSITORY_MOUNT, HOME_MOUNT],
      launchDirectory: LAUNCH,
    })
    const initial = processes.spawned.map((cmd) => cmd[0])
    await mounting
    expect(initial).toEqual(['git', 'sh'])
  })

  it('writes a repository mount into every checkout and reports the launch directory once', async () => {
    const files = new StubFileSystemPort()
    const reported: { path: string; state: EProjectFileState }[][] = []

    await mountProjectFiles({
      deps: { files, processes: new GitProcesses() },
      mounts: [REPOSITORY_MOUNT, HOME_MOUNT],
      launchDirectory: LAUNCH,
      onMounted: (outcomes) => reported.push(outcomes.map(({ path, state }) => ({ path, state }))),
    })

    expect(files.contents.get(`${LAUNCH}/apps/api/.env.keys`)).toBe('KEY=1')
    expect(files.contents.get(`${WORKTREE}/apps/api/.env.keys`)).toBe('KEY=1')
    expect(files.contents.get(`${HOME}/notes.md`)).toBe('note')
    expect(reported).toEqual([
      [
        { path: 'apps/api/.env.keys', state: EProjectFileState.WrittenLocallyExcluded },
        { path: '~/notes.md', state: EProjectFileState.Written },
      ],
    ])
  })

  it('mounts without asking git when only home mounts are configured', async () => {
    const files = new StubFileSystemPort()
    const processes = new GitProcesses()

    await mountProjectFiles({
      deps: { files, processes },
      mounts: [HOME_MOUNT],
      launchDirectory: LAUNCH,
    })

    expect(processes.spawned.map((cmd) => cmd.join(' '))).toEqual(['sh -c printf %s "$HOME"'])
    expect(files.contents.get(`${HOME}/notes.md`)).toBe('note')
  })
})

describe('mountCheckoutFiles', () => {
  it('writes only the repository mounts into the given checkout', async () => {
    const files = new StubFileSystemPort()

    await mountCheckoutFiles({
      deps: { files, processes: new GitProcesses() },
      mounts: [REPOSITORY_MOUNT, HOME_MOUNT],
      directory: WORKTREE,
    })

    expect(files.contents.get(`${WORKTREE}/apps/api/.env.keys`)).toBe('KEY=1')
    expect(files.contents.get(`${HOME}/notes.md`)).toBeUndefined()
    expect(files.contents.get(`${LAUNCH}/apps/api/.env.keys`)).toBeUndefined()
  })
})
