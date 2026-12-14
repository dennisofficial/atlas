import { describe, expect, it } from 'bun:test'

import type { FileSystemEntry, ProcessPort } from '@dltech/atlas-core'

import { ensureWorkspace } from '../workspace-setup'
import { placeStagedClone } from '../workspace-staging'
import { GatedClones, RecordingProcessPort, StubFileSystemPort } from './workspace-fakes'

const LAUNCH = '/atlas/workspaces/app'

class RemovalLog extends StubFileSystemPort {
  readonly removed: string[] = []

  override removeFile(args: { path: string }): Promise<void> {
    this.removed.push(args.path)
    return super.removeFile(args)
  }
}

const prepareOn = (args: { processes: ProcessPort; files: StubFileSystemPort; host: string }) =>
  ensureWorkspace({
    calls: { ackScope: () => Promise.resolve() },
    processes: args.processes,
    files: args.files,
    workspace: {
      remoteUrl: 'https://github.com/acme/app.git',
      baseBranch: null,
      additionalRepos: [],
      setupScript: '',
    },
    githubToken: null,
    launchDirectory: LAUNCH,
    sandboxName: `sandbox-${args.host}`,
  })

const cloneWarningsOf = (result: Awaited<ReturnType<typeof prepareOn>>) =>
  (result.ok ? (result.warnings ?? []) : [result.reason]).filter((warning) =>
    warning.includes('clone'),
  )

const cloneDirsOf = (processes: { spawned: readonly { cmd: readonly string[]; cwd: string }[] }) =>
  processes.spawned.filter((call) => call.cmd.includes('clone')).map((call) => call.cwd)

describe('two prepares cloning into one pod at once', () => {
  it('clones each into its own staging dir and both end with the workspace', async () => {
    const processes = new GatedClones({ expected: 2 })
    const files = new StubFileSystemPort()

    const results = await Promise.all([
      prepareOn({ processes, files, host: 'draining' }),
      prepareOn({ processes, files, host: 'taking-over' }),
    ])

    const [first, second] = cloneDirsOf(processes)
    expect(first).not.toBe(second)
    expect(results.map(cloneWarningsOf)).toEqual([[], []])
    expect(files.directories.has(LAUNCH)).toBe(true)
  })

  it('cleans up only its own staging dir when its clone fails', async () => {
    let clones = 0
    const processes = new RecordingProcessPort({
      exitCodeOf: (call) => (call.cmd.includes('clone') && ++clones === 1 ? 1 : 0),
    })
    const files = new RemovalLog()

    const [drained, takenOver] = await Promise.all([
      prepareOn({ processes, files, host: 'draining' }),
      prepareOn({ processes, files, host: 'taking-over' }),
    ])

    const [failedDir, clonedDir] = cloneDirsOf(processes)
    expect(failedDir).toBeDefined()
    expect(files.removed).toContain(failedDir ?? '')
    expect(files.removed).not.toContain(clonedDir)
    expect(cloneWarningsOf(drained).join('\n')).toContain('workspace clone failed')
    expect(cloneWarningsOf(takenOver)).toEqual([])
    expect(files.directories.has(LAUNCH)).toBe(true)
  })
})

class OccupiedTarget extends StubFileSystemPort {
  constructor(private readonly entries: readonly FileSystemEntry[]) {
    super()
  }

  override rename(): Promise<void> {
    return Promise.reject(new Error('ENOTEMPTY'))
  }

  override readDirectory(): Promise<readonly FileSystemEntry[]> {
    return Promise.resolve(this.entries)
  }
}

const entry: FileSystemEntry = { name: '.git', isFile: () => false, isDirectory: () => true }

describe('placing a staged clone', () => {
  it('accepts a target that another prepare filled first and drops its own copy', async () => {
    const files = new OccupiedTarget([entry])
    await files.mkdir({ path: '/w/.atlas-workspace-staging-a' })

    const placed = await placeStagedClone({
      files,
      staging: '/w/.atlas-workspace-staging-a',
      target: '/w/app',
    })

    expect(placed).toBe(true)
    expect(files.directories.has('/w/.atlas-workspace-staging-a')).toBe(false)
  })

  it('fails when the move fails and nothing else filled the target', async () => {
    const placed = await placeStagedClone({
      files: new OccupiedTarget([]),
      staging: '/w/.atlas-workspace-staging-a',
      target: '/w/app',
    })

    expect(placed).toBe(false)
  })
})
