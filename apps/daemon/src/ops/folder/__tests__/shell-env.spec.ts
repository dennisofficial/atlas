import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import type { DaemonGroup } from '@dltech/atlas-protocol/engine'

import { folderGroup } from '..'
import { FakeS3 } from '../../../testing/fake-s3'
import type { DaemonOpsDeps } from '../../deps'
import { accessOf } from './folder-rig'

let s3: FakeS3
let disk: string
const groups: DaemonGroup[] = []

const groupOf = (deps: DaemonOpsDeps): DaemonGroup => {
  const group = folderGroup(deps)({ publish: () => undefined })
  groups.push(group)
  return group
}

const freshDeps = (): DaemonOpsDeps => ({
  env: { PATH: process.env.PATH },
  home: join(disk, 'daemon'),
})

const openFolder = async (group: DaemonGroup): Promise<void> => {
  await group.ops[0]?.run({
    op: {
      op: 'folder.sync',
      root: join(disk, 'routine'),
      access: accessOf(s3),
      snapshot: 'run-1',
      pull: true,
      waitMs: 5_000,
    },
    ctx: {
      key: 'k',
      signal: new AbortController().signal,
      output: () => undefined,
      publish: () => undefined,
    },
  })
}

const shell = async (args: { deps: DaemonOpsDeps; command: string }): Promise<string> => {
  const child = Bun.spawn(['bash', '-c', args.command], { env: args.deps.env, stdout: 'pipe' })
  return (await new Response(child.stdout).text()).trim()
}

beforeEach(async () => {
  s3 = new FakeS3()
  disk = await mkdtemp(join(tmpdir(), 'atlas-folder-shell-'))
})

afterEach(async () => {
  await Promise.all(groups.splice(0).map((group) => group.stop?.()))
  await s3.stop()
  await rm(disk, { recursive: true, force: true })
})

describe('the folder in a shell', () => {
  it('runs a tool from bin/ by its name and names the folder', async () => {
    const deps = freshDeps()
    await openFolder(groupOf(deps))
    const bin = join(disk, 'routine', 'bin')
    await mkdir(bin)
    await writeFile(join(bin, 'greet'), '#!/bin/sh\necho "hello $1"\n')
    await chmod(join(bin, 'greet'), 0o755)
    expect(await shell({ deps, command: 'greet you' })).toBe('hello you')
    expect(await shell({ deps, command: 'echo $ATLAS_ROUTINE_DIR' })).toBe(join(disk, 'routine'))
  })

  it('knows the folder again after a restart, before any host connects', async () => {
    const first = groupOf(freshDeps())
    await openFolder(first)
    await first.stop?.()
    const deps = freshDeps()
    groupOf(deps)
    expect(deps.env.ATLAS_ROUTINE_DIR).toBe(join(disk, 'routine'))
    expect(deps.env.PATH?.startsWith(join(disk, 'routine', 'bin'))).toBe(true)
  })

  it('changes nothing for a session without a folder', () => {
    const deps = freshDeps()
    groupOf(deps)
    expect(deps.env).toEqual({ PATH: process.env.PATH })
  })
})
