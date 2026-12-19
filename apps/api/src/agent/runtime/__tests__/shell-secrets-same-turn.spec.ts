import { beforeAll, describe, expect, it } from 'bun:test'

import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { toThreadId, type ProcessPort, type SpawnCommand } from '@dltech/atlas-core'

import { BashTool } from '@dltech/atlas-tools/bash'
import { files, launcher, processes, useTempAtlasHome } from '@dltech/atlas-tools/__tests__/support'
import { exportEnvSecretsOf } from '../env-secrets'
import { envSecretsRefresher } from '../env-secrets-refresh'
import { ShellEnvCell } from '../shell-env'

useTempAtlasHome()

let root = ''

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'atlas-shell-secrets-'))
})

describe('a secret set during a turn', () => {
  it('is in the env of the next shell the same session starts', async () => {
    const stored: { name: string; value: string }[] = []
    const cell = new ShellEnvCell({ identityOf: async () => ({ name: 'n', email: 'e' }) })
    const refresh = envSecretsRefresher({
      cell,
      userId: 'usr-1',
      projectId: 'prj-1',
      sessionId: 'ses-1',
      source: {
        read: async () => exportEnvSecretsOf({ user: [], group: [], project: [...stored] }),
      },
    })
    const spawned: SpawnCommand[] = []
    const recording = {
      spawn: (args: SpawnCommand) => {
        spawned.push(args)
        return processes.spawn(args)
      },
      which: (args: Parameters<ProcessPort['which']>[0]) => processes.which(args),
    } as ProcessPort
    const bash = new BashTool({
      launcher,
      files,
      processes: recording,
      shellEnv: async () => {
        await refresh()
        return cell.current()
      },
    })
    const run = (key: string) =>
      bash.invoke({
        input: { description: 'Print a word', command: 'echo hi' },
        signal: new AbortController().signal,
        idempotencyKey: key,
        projectDirectory: root,
        threadId: toThreadId('thread-1'),
      })

    await run('before')
    stored.push({ name: 'NEW_TOKEN', value: 'secret-1' })
    await run('after')

    expect(spawned[0]?.env).toEqual({})
    expect(spawned[1]?.env).toEqual({ NEW_TOKEN: 'secret-1' })
  })
})
