import { describe, expect, it } from 'bun:test'

import { callKeySchema } from '@dltech/atlas-protocol'
import type { SpawnCommand } from '@dltech/atlas-core'

import { cloudCheckoutMounterOf, cloudFilesMounterOf } from '../cloud-files-mount'
import { EProjectFileState, type ScopedFileMount } from '../project-files'
import { RecordingProcessPort, StubFileSystemPort } from './workspace-fakes'

const MOUNT: ScopedFileMount = { path: '~/.config/tool.env', contents: 'x', mode: 0o600 }
const REPOSITORY_MOUNT: ScopedFileMount = {
  path: 'apps/api/.env.keys',
  contents: 'K=1',
  mode: 0o600,
}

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

const gitStdoutOf = (args: SpawnCommand): string | undefined =>
  args.cmd.join(' ') === 'git rev-parse --git-path info/exclude' ? '.git/info/exclude\n' : undefined

describe('cloudCheckoutMounterOf', () => {
  it('writes the repository mounts into the checkout and acks a scope of its own', async () => {
    const acked: string[] = []
    const files = new StubFileSystemPort()
    const mount = cloudCheckoutMounterOf({
      source: { read: async () => [REPOSITORY_MOUNT, MOUNT] },
      userId: 'user-1',
      projectId: 'project-1',
      launchDirectory: '/workspace/repo',
      files,
      processes: new RecordingProcessPort({ stdoutOf: gitStdoutOf }),
      calls: { ackScope: async ({ scopeKey }) => void acked.push(scopeKey) },
    })

    await mount?.({ directory: '/workspace/repo/.atlas/worktrees/a' })

    expect(files.contents.get('/workspace/repo/.atlas/worktrees/a/apps/api/.env.keys')).toBe('K=1')
    expect(files.contents.get('/home/user/.config/tool.env')).toBeUndefined()
    expect(acked).toHaveLength(1)
    const [scopeKey] = acked
    expect(scopeKey === undefined ? false : callKeySchema.safeParse(scopeKey).success).toBe(true)
    expect(scopeKey).toMatch(/^sync:files:checkout:[0-9a-f]{16}:[0-9a-f]{8}$/)
  })

  it('gives each checkout its own protocol-safe scope', async () => {
    const acked: string[] = []
    const args = {
      source: { read: async () => [REPOSITORY_MOUNT] },
      userId: 'user-1',
      projectId: 'project-1',
      launchDirectory: '/workspace/repo',
      files: new StubFileSystemPort(),
      processes: new RecordingProcessPort(),
      calls: { ackScope: async ({ scopeKey }: { scopeKey: string }) => void acked.push(scopeKey) },
    }
    const mount = cloudCheckoutMounterOf(args)

    await mount?.({ directory: '/workspace/repo/.atlas/worktrees/a' })
    await mount?.({ directory: '/workspace/repo/.atlas/worktrees/b' })

    expect(new Set(acked).size).toBe(2)
    expect(acked.every((key) => callKeySchema.safeParse(key).success)).toBe(true)
  })

  it('has no mounter when the session reads no Cloud files', () => {
    expect(
      cloudCheckoutMounterOf({
        source: undefined,
        userId: 'user-1',
        projectId: 'project-1',
        launchDirectory: '/workspace/repo',
        files: new StubFileSystemPort(),
        processes: new RecordingProcessPort(),
        calls: { ackScope: async () => undefined },
      }),
    ).toBeUndefined()
  })
})

describe('cloudFilesMounterOf', () => {
  it('reads the current mounts, writes them and acks a scope of its own for the version', async () => {
    const { mount, acked } = rigOf({ read: async () => [MOUNT] })
    const outcomes = await mount({ version: '2:20' })
    expect(outcomes).toEqual([{ path: '~/.config/tool.env', state: EProjectFileState.Written }])
    expect(acked).toEqual([expect.stringMatching(/^sync:files:2:20:[0-9a-f]{8}$/)])
    expect(callKeySchema.safeParse(acked[0] ?? '').success).toBe(true)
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
