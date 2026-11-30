import { describe, expect, it } from 'bun:test'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { CallFailureError, ECallFailure } from '@dltech/atlas-protocol'
import { WORKLOAD_CGROUP_ENV } from '@dltech/atlas-sandbox'

import { ManagedProcess } from '../managed'

const collect = (): { text(): string; handler(bytes: Uint8Array): void } => {
  const parts: string[] = []
  return {
    text: () => parts.join(''),
    handler: (bytes) => void parts.push(new TextDecoder().decode(bytes)),
  }
}

const spawnFailure = (args: { cmd: string[]; cwd: string }): CallFailureError['failure'] => {
  try {
    ManagedProcess.spawn({
      cmd: args.cmd,
      cwd: args.cwd,
      env: { PATH: process.env.PATH },
      onStdout: () => {},
      onStderr: () => {},
    })
  } catch (error) {
    if (error instanceof CallFailureError) return error.failure
    throw error
  }
  throw new Error('spawn did not fail')
}

describe('ManagedProcess input', () => {
  it('pipes written bytes to the child and ends it on close', async () => {
    const out = collect()
    const child = ManagedProcess.spawn({
      cmd: ['cat'],
      env: { PATH: process.env.PATH },
      onStdout: out.handler,
      onStderr: () => {},
      input: true,
    })
    expect(child.acceptsInput()).toBe(true)
    expect(child.writeInput(new TextEncoder().encode('hello\n'))).toBe(true)
    child.closeInput()
    const exit = await child.exit()
    expect(exit.exitCode).toBe(0)
    expect(out.text()).toBe('hello\n')
  })

  it('refuses input when it was not asked for', async () => {
    const child = ManagedProcess.spawn({
      cmd: ['cat'],
      env: { PATH: process.env.PATH },
      onStdout: () => {},
      onStderr: () => {},
    })
    expect(child.acceptsInput()).toBe(false)
    expect(child.writeInput(new TextEncoder().encode('x'))).toBe(false)
    expect((await child.exit()).exitCode).toBe(0)
  })
})

describe('ManagedProcess spawn failure', () => {
  it('names a missing working directory instead of the shell', () => {
    const failure = spawnFailure({ cmd: ['/bin/sh', '-c', 'true'], cwd: '/nonexistent-dir/tree' })
    expect(failure.code).toBe(ECallFailure.SpawnFailed)
    expect(failure.message).toBe('the working directory /nonexistent-dir/tree does not exist')
  })

  it('keeps the spawn error for a missing binary in a real directory', () => {
    const failure = spawnFailure({ cmd: ['/nonexistent/tool'], cwd: tmpdir() })
    expect(failure.code).toBe(ECallFailure.SpawnFailed)
    expect(failure.message).toContain('/nonexistent/tool')
  })
})

describe('ManagedProcess killNow', () => {
  it('ends a child that ignores SIGTERM without the grace period', async () => {
    const child = ManagedProcess.spawn({
      cmd: ['sh', '-c', 'trap "" TERM; printf ready; exec tail -f /dev/null'],
      env: { PATH: process.env.PATH },
      onStdout: () => {},
      onStderr: () => {},
    })
    const startedAt = performance.now()
    child.killNow()
    const exit = await child.exit()
    expect(exit.signal).toBe('SIGKILL')
    expect(performance.now() - startedAt).toBeLessThan(1_000)
  })
})

const boxedIn = async (args: { demoted?: boolean }): Promise<boolean> => {
  const workGroup = mkdtempSync(join(tmpdir(), 'atlas-work-'))
  const previous = process.env[WORKLOAD_CGROUP_ENV]
  process.env[WORKLOAD_CGROUP_ENV] = workGroup
  try {
    const child = ManagedProcess.spawn({
      cmd: ['true'],
      env: { PATH: process.env.PATH },
      onStdout: () => {},
      onStderr: () => {},
      ...(args.demoted === undefined ? {} : { demoted: args.demoted }),
    })
    await child.exit()
    return existsSync(join(workGroup, `w-${child.pid}`))
  } finally {
    if (previous === undefined) delete process.env[WORKLOAD_CGROUP_ENV]
    else process.env[WORKLOAD_CGROUP_ENV] = previous
    rmSync(workGroup, { recursive: true, force: true })
  }
}

describe.skipIf(process.platform !== 'linux')('ManagedProcess priority', () => {
  it('boxes a workload child in the workload cgroup', async () => {
    expect(await boxedIn({})).toBe(true)
  })

  it('keeps a daemon-side child out of the workload cgroup', async () => {
    expect(await boxedIn({ demoted: false })).toBe(false)
  })
})
