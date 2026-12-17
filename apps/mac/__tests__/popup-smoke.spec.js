import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

const HERE = import.meta.dirname
const APP = join(HERE, '..')
const MAIN = join(HERE, 'popup-smoke-main.js')
const ELECTRON = join(APP, 'node_modules/.bin/electron')
const EVIDENCE = process.env.ATLAS_BROWSER_EVIDENCE ?? join(tmpdir(), 'atlas-popup-smoke')
const ENABLED = process.env.ATLAS_BROWSER_E2E === '1'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function startDisplay() {
  if (process.platform !== 'linux' || process.env.DISPLAY !== undefined) return undefined
  const display = ':99'
  const server = spawn('Xvfb', [display, '-screen', '0', '1920x1200x24', '-nolisten', 'tcp'], {
    stdio: 'ignore',
  })
  for (let waited = 0; waited < 10_000; waited += 100) {
    if (existsSync('/tmp/.X11-unix/X99')) return { server, display }
    await sleep(100)
  }
  server.kill('SIGKILL')
  throw new Error('Xvfb did not start on :99')
}

async function runElectron() {
  const flags = process.getuid?.() === 0 ? ['--no-sandbox'] : []
  const xvfb = await startDisplay()
  const child = spawn(ELECTRON, [...flags, MAIN], {
    cwd: APP,
    env: { ...process.env, DISPLAY: process.env.DISPLAY ?? xvfb?.display ?? ':0' },
  })
  const out = []
  const err = []
  child.stdout.on('data', (chunk) => out.push(chunk))
  child.stderr.on('data', (chunk) => err.push(chunk))
  const timer = setTimeout(() => child.kill('SIGKILL'), 45_000)
  const code = await new Promise((resolve) => child.on('close', resolve))
  clearTimeout(timer)
  child.on('close', () => xvfb?.server.kill('SIGKILL'))
  xvfb?.server.kill('SIGKILL')
  const stdout = Buffer.concat(out).toString()
  const line = stdout
    .split('\n')
    .filter((printed) => printed.startsWith('RESULT '))
    .at(-1)
  if (line === undefined) {
    throw new Error(`electron printed no RESULT (exit ${code})\n${stdout}\n${Buffer.concat(err)}`)
  }
  return {
    result: JSON.parse(line.slice('RESULT '.length)),
    code,
    stderr: Buffer.concat(err).toString(),
  }
}

describe.skipIf(!ENABLED)('native popup in an Electron window', () => {
  test(
    'keeps the blank document a page scripted, its opener and its close event',
    async () => {
      const { result, stderr } = await runElectron()
      mkdirSync(EVIDENCE, { recursive: true })
      writeFileSync(join(EVIDENCE, 'popup-report.json'), JSON.stringify(result, null, 1))
      if (result.error !== undefined) throw new Error(`${result.error}\n${stderr}`)

      expect(result.sharedProfile).toBe(true)
      expect(result.isolated).toBe(true)
      expect(result.scripted).toBe('scripted document')
      expect(result.afterShow).toBe('scripted document')
      expect(result.throughOpener).toBe('scripted document')
      expect(result.postedBody).toContain('posted-by-form')
      expect(result.closedTimes).toBe(1)
      expect(result.closed).toBe(1)
      expect(result.openerAlive).toBe(true)
      expect(result.openerMarker).toBe('scripted document')
    },
    { timeout: 90_000 },
  )
})
