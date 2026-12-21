import { afterEach, describe, expect, it, spyOn } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { CallFailureError, type CallOp } from '@dltech/atlas-protocol'
import type { CallContext, DaemonGroup } from '@dltech/atlas-protocol/engine'

import type { DaemonOpsDeps } from '../ops/deps'
import { baseSide } from '../ops/changes/sides'
import { runGit } from '../ops/git/git'
import { previewsGroup } from '../ops/previews'
import { servicesGroup } from '../ops/services'
import { spawnPty } from '../ops/terminal/pty'

const CTX: CallContext = {
  key: 'k',
  signal: new AbortController().signal,
  output: () => undefined,
  publish: () => undefined,
}

const made: string[] = []

const scratch = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-spawn-failure-'))
  made.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const failureOf = async (run: () => unknown): Promise<string> => {
  try {
    await run()
  } catch (error) {
    if (error instanceof CallFailureError) return error.message
    throw error
  }
  throw new Error('expected a call failure')
}

const runOp = (args: { group: DaemonGroup; op: CallOp }): Promise<unknown> => {
  const registered = args.group.ops.find((one) => one.op === args.op.op)
  if (registered === undefined) throw new Error(`no op ${args.op.op}`)
  return Promise.resolve(registered.run({ op: args.op, ctx: CTX }))
}

const MISSING_DIR = '/nonexistent-atlas/tree'
const NOT_FOUND = /^(ENOENT|Executable not found)/

describe('daemon spawn failure messages', () => {
  it('names the git failure without an error-class prefix', async () => {
    const deps: DaemonOpsDeps = { env: { PATH: process.env.PATH }, home: tmpdir() }
    const message = await failureOf(() =>
      runGit({ deps, repoPath: tmpdir(), argv: ['status'], cwd: MISSING_DIR }),
    )
    expect(message).toBe(`git could not start: the working directory ${MISSING_DIR} does not exist`)
  })

  it('names a missing git binary when reading a base side', async () => {
    const deps: DaemonOpsDeps = { env: { PATH: scratch() }, home: tmpdir() }
    const message = await failureOf(() =>
      baseSide({ deps, repoPath: tmpdir(), ref: 'HEAD', path: 'a.txt' }),
    )
    expect(message.startsWith('git could not start: ')).toBe(true)
    expect(message.slice('git could not start: '.length)).toMatch(NOT_FOUND)
  })

  it('names a missing shell when a terminal cannot open', async () => {
    const shell = join(scratch(), 'no-shell')
    const deps: DaemonOpsDeps = { env: { PATH: process.env.PATH, SHELL: shell }, home: tmpdir() }
    const message = await failureOf(() =>
      spawnPty({ deps, cols: 80, rows: 24, onChunk: () => undefined }),
    )
    expect(message).toMatch(NOT_FOUND)
    expect(message).toContain(shell)
  })

  it('names the file error when a service log cannot open', async () => {
    const home = scratch()
    writeFileSync(join(home, 'services'), 'not a directory')
    const group = servicesGroup({ env: { PATH: process.env.PATH }, home })({
      publish: () => undefined,
    })
    const message = await failureOf(() =>
      runOp({
        group,
        op: { op: 'services.start', serviceId: 'svc', command: 'true', cwd: home },
      }),
    )
    expect(message).toStartWith('ENOTDIR: ')
  })

  it('names a missing cloudflared on ensure and on a start from the stored token', async () => {
    const home = scratch()
    const deps: DaemonOpsDeps = {
      env: { PATH: process.env.PATH },
      home,
      cloudflaredPath: join(home, 'cloudflared'),
    }
    const logged = spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const first = previewsGroup(deps)({ publish: () => undefined })
      const ensured = await failureOf(() =>
        runOp({ group: first, op: { op: 'previews.ensure', tunnelToken: 'token' } }),
      )
      await first.stop?.()
      expect(ensured.startsWith('cloudflared could not start: ')).toBe(true)
      expect(ensured.slice('cloudflared could not start: '.length)).toMatch(NOT_FOUND)

      const second = previewsGroup(deps)({ publish: () => undefined })
      const prefix = 'previews: the tunnel did not come up from the token in the pod: '
      const lineOf = (): string | undefined =>
        logged.mock.calls.map((call) => String(call[0])).find((line) => line.startsWith(prefix))
      for (let turn = 0; turn < 100 && lineOf() === undefined; turn += 1) await Bun.sleep(20)
      await second.stop?.()
      expect(lineOf()).toBe(`${prefix}${ensured}`)
    } finally {
      logged.mockRestore()
    }
  })
})
