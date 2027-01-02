import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import { ECallStatus, type DaemonEvent } from '@dltech/atlas-protocol'

import { startRig, type Rig } from './keeper-rig'

const rigs: Rig[] = []
const scratch: string[] = []

afterEach(async () => {
  for (const rig of rigs.splice(0)) await rig.close()
  for (const directory of scratch.splice(0)) rmSync(directory, { recursive: true, force: true })
})

const boot = async (args?: { entry?: string }): Promise<Rig> => {
  const rig = await startRig(args)
  rigs.push(rig)
  return rig
}

const directoryIn = (parent: string, name: string): string => {
  const directory = join(parent, name)
  mkdirSync(directory, { recursive: true })
  return realpathSync(directory)
}

const eventWhere = (rig: Rig, matches: (event: DaemonEvent) => boolean, label: string) =>
  rig.session().until((frame) => frame.kind === 'event' && matches(frame.event), {
    timeoutMs: 20_000,
    label,
  })

const GATED_ECHO = [
  'import { existsSync } from "node:fs"',
  'for await (const line of console) {',
  '  const message = JSON.parse(line)',
  '  while (message.method === "slow" && !existsSync(process.env.GATE)) await Bun.sleep(10)',
  '  console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { pid: process.pid } }))',
  '}',
].join('\n')

const git = (cwd: string, ...argv: string[]): void => {
  const run = Bun.spawnSync({
    cmd: ['git', '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...argv],
    cwd,
  })
  expect(run.exitCode).toBe(0)
}

const answeredBy = (value: unknown): unknown =>
  (value as { response: { result: { pid: number } } }).response.result.pid

describe('replacing the daemon', () => {
  it('keeps an mcp server and answers the request it had in flight', async () => {
    const rig = await boot()
    const gate = join(rig.home, 'mcp.gate')
    const spawned = (await rig.value({
      op: 'mcp.spawn',
      serverId: 'docs',
      command: process.execPath,
      args: ['-e', GATED_ECHO],
      env: { GATE: gate },
      specHash: 'h1',
    })) as { pid: number }
    const op = { op: 'mcp.request', serverId: 'docs', method: 'slow', timeoutMs: 30_000 } as const
    rig.send({ key: 'slow', op })

    await rig.replace()

    rig.send({ key: 'slow', op })
    writeFileSync(gate, '')
    const slow = await rig.result('slow')
    if (slow.status !== ECallStatus.Ok) throw new Error(JSON.stringify(slow.error))
    expect(answeredBy(slow.value)).toBe(spawned.pid)
    expect(await rig.value({ op: 'mcp.list' })).toEqual([
      { serverId: 'docs', pid: spawned.pid, running: true },
    ])
    const next = await rig.value({
      op: 'mcp.request',
      serverId: 'docs',
      method: 'now',
      timeoutMs: 30_000,
    })
    expect(answeredBy(next)).toBe(spawned.pid)
  }, 60_000)

  it('keeps watching directories and repositories', async () => {
    const rig = await boot()
    const watched = directoryIn(rig.home, 'watched')
    const repo = directoryIn(rig.home, 'repo')
    git(repo, 'init', '-b', 'main')
    git(repo, 'commit', '--allow-empty', '-m', 'one')
    await rig.value({ op: 'watch.start', watchId: 'w', roots: [watched] })
    await rig.value({ op: 'git.watch', repoPath: repo })

    await rig.replace(async () => {
      git(repo, 'branch', 'away')
    })

    await eventWhere(
      rig,
      (event) => event.type === 'watch.changed' && event.paths.includes(watched),
      'a reload of the watch',
    )
    await eventWhere(
      rig,
      (event) =>
        event.type === 'git.branches' && event.set.branches.some((one) => one.name === 'away'),
      'the branch made while no daemon was there',
    )
    const added = join(watched, 'added')
    writeFileSync(added, '')
    await eventWhere(
      rig,
      (event) => event.type === 'watch.changed' && event.paths.includes(added),
      'a change after the replacement',
    )
    git(repo, 'branch', 'later')
    await eventWhere(
      rig,
      (event) =>
        event.type === 'git.branches' && event.set.branches.some((one) => one.name === 'later'),
      'a branch made after the replacement',
    )
  }, 60_000)

  it('keeps work when the daemon and its keeper run from the bundle', async () => {
    const out = mkdtempSync(join(tmpdir(), 'atlas-keeper-bundle-'))
    scratch.push(out)
    const built = await Bun.build({
      entrypoints: [join(import.meta.dir, '../index.ts')],
      outdir: out,
      naming: 'daemon.js',
      target: 'bun',
    })
    expect(built.success).toBe(true)
    const rig = await boot({ entry: join(out, 'daemon.js') })
    const launched = await rig.value({
      op: 'shells.launch',
      shellId: 'sleeper',
      command: 'sleep 60',
      cwd: rig.home,
    })
    const bootId = rig.bootId()

    await rig.replace()

    expect(rig.bootId()).toBe(bootId)
    expect(await rig.value({ op: 'shells.list' })).toEqual([
      expect.objectContaining({
        shellId: 'sleeper',
        status: 'running',
        pid: (launched as { pid: number }).pid,
      }),
    ])
  }, 60_000)
})
