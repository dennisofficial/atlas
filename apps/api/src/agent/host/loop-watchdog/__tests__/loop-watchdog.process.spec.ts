import { describe, expect, it } from 'bun:test'

const FAST_POLICY_ENV = {
  ATLAS_LOOP_WATCHDOG_BEAT_MS: '100',
  ATLAS_LOOP_WATCHDOG_STALL_MS: '1500',
  ATLAS_LOOP_WATCHDOG_WINDOW_MS: '2000',
}

async function runFixture({ file, env }: { file: string; env: Record<string, string> }) {
  const child = Bun.spawn(['bun', `${import.meta.dir}/fixtures/${file}`], {
    env: { ...process.env, ...env },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const stderr = await new Response(child.stderr).text()
  await child.exited
  return { stderr, exitCode: child.exitCode, signalCode: child.signalCode }
}

describe('loop watchdog in a real process', () => {
  it('SIGKILLs a process whose loop is blocked and logs why', async () => {
    const result = await runFixture({ file: 'blocked-loop.ts', env: FAST_POLICY_ENV })
    expect(result.signalCode).toBe('SIGKILL')
    const entry = JSON.parse(result.stderr.trim().split('\n').pop() ?? '')
    expect(entry).toMatchObject({ source: 'loop-watchdog', verdict: 'stalled' })
    expect(entry.lastBeatAgoMs).toBeGreaterThanOrEqual(1_500)
    expect(entry.rssBytes).toBeGreaterThan(0)
  }, 15_000)

  it('SIGKILLs a process whose loop is starved', async () => {
    const result = await runFixture({
      file: 'starved-loop.ts',
      env: { ...FAST_POLICY_ENV, ATLAS_LOOP_WATCHDOG_STALL_MS: '30000' },
    })
    expect(result.signalCode).toBe('SIGKILL')
    expect(result.stderr).toContain('"verdict":"starved"')
  }, 15_000)

  it('leaves a healthy process alone', async () => {
    const result = await runFixture({ file: 'healthy-loop.ts', env: FAST_POLICY_ENV })
    expect(result.signalCode).toBeNull()
    expect(result.exitCode).toBe(0)
    expect(result.stderr).not.toContain('loop-watchdog')
  }, 15_000)
})
