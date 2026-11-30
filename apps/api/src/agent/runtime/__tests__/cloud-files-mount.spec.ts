import { describe, expect, it } from 'bun:test'

import { cloudFilesMounterOf } from '../cloud-files-mount'
import { EProjectFileState, type ScopedFileMount } from '../project-files'
import { RecordingProcessPort, StubFileSystemPort } from './workspace-fakes'

const MOUNT: ScopedFileMount = { path: '~/.config/tool.env', contents: 'x', mode: 0o600 }

const rigOf = (args: { read: () => Promise<readonly ScopedFileMount[]> }) => {
  const acked: string[] = []
  const files = new StubFileSystemPort()
  const processes = new RecordingProcessPort({ chunks: ['/home/user'] })
  const mount = cloudFilesMounterOf({
    source: { read: args.read },
    userId: 'user-1',
    projectId: 'project-1',
    launchDirectory: '/workspace/repo',
    files,
    processes,
    calls: { ackScope: async ({ scopeKey }) => void acked.push(scopeKey) },
  })
  return { mount, acked, processes }
}

describe('cloudFilesMounterOf', () => {
  it('reads the current mounts, writes them and acks a scope of its own for the version', async () => {
    const { mount, acked } = rigOf({ read: async () => [MOUNT] })
    const outcomes = await mount({ version: '2:20' })
    expect(outcomes).toEqual([{ path: '~/.config/tool.env', state: EProjectFileState.Written }])
    expect(acked).toEqual(['sync:files:2:20'])
  })

  it('reports no outcome and spawns nothing when no mount is left', async () => {
    const { mount, processes } = rigOf({ read: async () => [] })
    expect(await mount({ version: '1:1' })).toEqual([])
    expect(processes.spawned).toEqual([])
  })

  it('throws, without touching the pod, when the mounts cannot be read', async () => {
    const { mount, acked, processes } = rigOf({
      read: async () => {
        throw new Error('database down')
      },
    })
    await expect(mount({ version: '2:20' })).rejects.toThrow('database down')
    expect(processes.spawned).toEqual([])
    expect(acked).toEqual([])
  })
})
