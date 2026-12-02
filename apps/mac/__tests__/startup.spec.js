import { describe, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const electron = join(root, 'node_modules', '.bin', 'electron')
const enabled = process.env.ATLAS_ELECTRON_STARTUP === '1' && existsSync(electron)

const start = async () => {
  const child = Bun.spawn([electron, '--no-sandbox', '.'], {
    cwd: root,
    env: { ...process.env, ATLAS_BUN: '/bin/false' },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const stop = setTimeout(() => child.kill(), 30_000)
  const stderr = await new Response(child.stderr).text()
  clearTimeout(stop)
  child.kill()
  return stderr
}

describe.skipIf(!enabled)('the mac entrypoint', () => {
  test('builds the window and reaches the host instead of failing on a missing import', async () => {
    const stderr = await start()
    expect(stderr).not.toMatch(/ReferenceError|is not defined/)
    expect(stderr).toContain('[desktop-host] the host did not start')
  }, 60_000)
})
