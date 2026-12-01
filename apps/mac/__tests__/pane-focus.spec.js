import { describe, expect, test } from 'bun:test'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const FIXTURE = join(import.meta.dir, 'fixtures', 'pane-focus-main.cjs')
const KILL_AFTER_MS = 55_000

const electronBinaryOf = () => {
  const root = join(import.meta.dir, '..', 'node_modules', 'electron')
  const executable = readFileSync(join(root, 'path.txt'), 'utf8').trim()
  return join(root, 'dist', executable)
}

const runProbe = () => {
  const binary = electronBinaryOf()
  const child = spawn(binary, ['--no-sandbox', '--disable-gpu', FIXTURE], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stdout = ''
  let stderr = ''
  const killed = new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve(true)
    }, KILL_AFTER_MS)
    const done = () => {
      clearTimeout(timer)
      resolve(false)
    }
    child.once('error', done)
    child.once('close', done)
  })
  child.stdout.on('data', (chunk) => {
    stdout += String(chunk)
  })
  child.stderr.on('data', (chunk) => {
    stderr += String(chunk)
  })
  const closed = new Promise((resolve) => {
    child.once('error', (error) => resolve({ code: -1, signal: null, error: String(error) }))
    child.once('close', (code, signal) => resolve({ code, signal }))
  })
  return Promise.all([closed, killed]).then(([exit, wasKilled]) => ({
    ...exit,
    wasKilled,
    stdout,
    stderr,
  }))
}

const parseProbe = ({ stdout }) => {
  const lines = stdout.split('\n')
  const jsonOf = (prefix) =>
    lines
      .filter((line) => line.startsWith(prefix))
      .map((line) => JSON.parse(line.slice(prefix.length)))
  const checks = jsonOf('CHECK ')
  const summary = jsonOf('SUMMARY ').at(-1)
  return { checks, summary }
}

describe.skipIf(process.env.ATLAS_ELECTRON_FOCUS !== '1')('native pane focus', () => {
  test('a hidden retained preview never takes keyboard focus from the composer', async () => {
    expect(existsSync(electronBinaryOf())).toBe(true)

    const result = await runProbe()
    const { checks, summary } = parseProbe(result)
    const failed = checks.filter((check) => !check.ok)

    if (result.code !== 0) console.error(result.stderr.slice(-4000))
    if (failed.length > 0) console.error(failed)
    expect({ wasKilled: result.wasKilled, code: result.code }).toEqual({
      wasKilled: false,
      code: 0,
    })
    expect(failed).toEqual([])
    expect({ ok: summary?.ok, checks: checks.length }).toEqual({ ok: true, checks: 7 })
  }, 60_000)
})
