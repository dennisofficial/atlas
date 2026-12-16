import { describe, expect, it } from 'bun:test'

import { captureCheckedOut } from '../workspace-checkout'
import { checkSentinels, sentinelsOf } from '../workspace-state'
import { RecordingProcessPort, StubFileSystemPort } from './workspace-fakes'

class TrackedFiles extends StubFileSystemPort {
  readonly reads: string[] = []

  override stat(args: { path: string }) {
    this.reads.push(args.path)
    return super.stat(args)
  }
}

describe('cold workspace preparation', () => {
  const sentinels = sentinelsOf('/workspace/.atlas-agent')
  const launchDirectory = '/workspace/app'

  it('reads both markers together and checks the directory only for a materialized setup', async () => {
    const files = new TrackedFiles()
    files.contents.set(sentinels.materialized, 'x')
    files.directories.add(launchDirectory)
    const pending = checkSentinels({
      deps: { processes: new RecordingProcessPort(), files },
      sentinels,
      launchDirectory,
    })
    expect(files.reads).toEqual([sentinels.materialized, sentinels.setupRan])
    expect(await pending).toEqual({ materialized: true, setupRan: false })
    expect(files.reads).toEqual([sentinels.materialized, sentinels.setupRan, launchDirectory])
  })

  it('skips the directory read on a fresh clone', async () => {
    const files = new TrackedFiles()
    const state = await checkSentinels({
      deps: { processes: new RecordingProcessPort(), files },
      sentinels,
      launchDirectory,
    })
    expect(files.reads).toEqual([sentinels.materialized, sentinels.setupRan])
    expect(state).toEqual({ materialized: false, setupRan: false })
  })

  it('starts branch reads together and reports each branch in repository order', async () => {
    const processes = new RecordingProcessPort({
      stdoutOf: ({ cwd }) => (cwd === launchDirectory ? 'main' : 'release'),
    })
    const reported: string[] = []
    const pending = captureCheckedOut({
      deps: { processes, files: new StubFileSystemPort() },
      workspace: {
        remoteUrl: 'https://github.com/acme/app.git',
        baseBranch: null,
        additionalRepos: [{ repo: 'acme/lib' }],
        setupScript: '',
      },
      launchDirectory,
      onCheckedOut: ({ branch }) => reported.push(branch),
    })
    expect(processes.spawned.map(({ cwd }) => cwd)).toEqual([launchDirectory, '/workspace/lib'])
    expect(await pending).toEqual([
      { repoPath: launchDirectory, base: 'main' },
      { repoPath: '/workspace/lib', base: 'release' },
    ])
    expect(reported).toEqual(['main', 'release'])
  })
})
