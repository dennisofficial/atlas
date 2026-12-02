import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { describe, expect, test } from 'bun:test'

const HERE = import.meta.dirname
const APP = dirname(HERE)
const WEB = join(APP, '../../apps/web')
const RENDERER = join(WEB, 'src/features/desktop/__tests__/browser-shortcut-renderer.tsx')
const FIXTURE = join(HERE, 'session-browser-fixture.ts')
const MAIN = join(HERE, 'shortcut-main.js')
const WORK = join(tmpdir(), `atlas-shortcut-e2e-${process.pid}`)
const EVIDENCE = process.env.ATLAS_BROWSER_EVIDENCE ?? join(WORK, 'evidence')
const KEYBOARD = join(WORK, 'type-keys')
const ENABLED = process.env.ATLAS_BROWSER_E2E === '1'

async function buildRenderer() {
  mkdirSync(WORK, { recursive: true })
  const build = await Bun.build({
    entrypoints: [RENDERER],
    outdir: WORK,
    naming: 'renderer.js',
    target: 'browser',
    format: 'esm',
    splitting: false,
    tsconfig: join(WEB, 'tsconfig.json'),
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'session-browser-fixture',
        setup(builder) {
          builder.onResolve(
            { filter: /^@\/features\/sessions\/data\/session-browser-api$/ },
            () => ({ path: FIXTURE }),
          )
        },
      },
    ],
  })
  if (!build.success) throw new Error(build.logs.map(String).join('\n'))
  copyFileSync(join(HERE, 'shortcut-host.html'), join(WORK, 'shortcut-host.html'))
  if (process.platform === 'darwin') {
    const compiled = Bun.spawnSync(['swiftc', join(HERE, 'type-keys.swift'), '-o', KEYBOARD], {
      stdout: 'pipe',
      stderr: 'pipe',
    })
    if (compiled.exitCode !== 0) {
      throw new Error(
        `macOS keyboard helper compile failed: ${Buffer.from(compiled.stderr).toString()}`,
      )
    }
  }
}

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

async function runElectron(scenario) {
  const { default: electronPath } = await import('electron')
  const flags = process.getuid?.() === 0 ? ['--no-sandbox'] : []
  const xvfb = await startDisplay()
  const child = spawn(electronPath, [...flags, MAIN], {
    cwd: APP,
    env: {
      ...process.env,
      DISPLAY: process.env.DISPLAY ?? xvfb?.display ?? ':0',
      ATLAS_BROWSER_E2E_DIR: WORK,
      ATLAS_BROWSER_EVIDENCE: EVIDENCE,
      ATLAS_MAC_KEYBOARD: process.platform === 'darwin' ? KEYBOARD : '',
      ...(scenario === undefined ? {} : { ATLAS_SHORTCUT_SCENARIO: scenario }),
    },
  })
  child.on('close', () => xvfb?.server.kill('SIGKILL'))
  const out = []
  const err = []
  child.stdout.on('data', (chunk) => out.push(chunk))
  child.stderr.on('data', (chunk) => err.push(chunk))
  const timer = setTimeout(() => child.kill('SIGKILL'), 240_000)
  const code = await new Promise((resolve) => child.on('close', resolve))
  clearTimeout(timer)
  const stdout = Buffer.concat(out).toString()
  const report = stdout
    .split('\n')
    .filter((line) => line.startsWith('RESULT '))
    .at(-1)
  if (report === undefined) {
    throw new Error(`electron printed no RESULT (exit ${code})\n${stdout}\n${Buffer.concat(err)}`)
  }
  return { result: JSON.parse(report.slice('RESULT '.length)), code, stdout }
}

describe.skipIf(!ENABLED)('real OS shortcuts against the production Mac browser', () => {
  test(
    'native menu and physical chords drive the production React browser executor',
    async () => {
      await buildRenderer()
      const { result, code } = await runElectron()
      if (result.error !== undefined) {
        throw new Error(`${result.error}\nexit code: ${code}`)
      }
      expect(code).toBe(0)

      expect(result.navigation.typedAddress).toBe(`${result.origin}/c`)
      expect(result.navigation.back).toBe(`${result.origin}/a`)
      expect(result.navigation.forward).toBe(`${result.origin}/b`)
      expect(result.navigation.pageField).toBe('abc')
      expect(result.navigation.reloads).toEqual([1, 1])

      expect(result.tabs.cycles).toEqual(['tab-1', 'tab-3', 'tab-1', 'tab-3', 'tab-1', 'tab-3'])
      expect(result.tabs.remaining).toBe(2)
      expect(result.saves).toBeGreaterThan(0)
      expect(result.tools.zoom.reset).toBe(0)
      expect(result.tools.find).toBe('1 of 3')
      expect(result.closeHandoff.focusedAfterFirst).toEqual([`${result.origin}/b`])
      expect(result.closeHandoff.modelAfterSecond).toEqual([`${result.origin}/c`])
      expect(result.closeHandoff.aliveAfterSecond).toEqual([`${result.origin}/c`])
      expect(result.noop.active).toBe('Composer')
      expect(result.modals.quitOverSheet).toBe('Are you sure you want to close Atlas?')

      expect(result.quit.title).toBe('Are you sure you want to close Atlas?')
      expect(result.quit.buttons).toEqual(['No', 'Yes'])
      expect(result.quit.dimmedGreen).toBeGreaterThan(40)
      expect(result.quit.dimmedGreen).toBeLessThan(190)
      expect(result.quit.ticks[1]).toBeGreaterThan(result.quit.ticks[0])
      expect(result.quit.cleanupBefore).toBe(0)
      expect(result.quit.cleanup).toBe(1)
      expect(result.quit.pagesReleased).toBe(true)
      expect(result.quit.field).toEqual({ before: 'keep', afterEscape: 'keep', afterNo: 'keep' })
      for (const sample of [result.quit.rgb.first, result.quit.rgb.second]) {
        expect(sample.g).toBeGreaterThan(sample.r + 40)
        expect(sample.g).toBeGreaterThan(sample.b + 40)
        expect(sample.g).toBeGreaterThanOrEqual(40)
        expect(sample.g).toBeLessThanOrEqual(190)
      }
      expect(Math.abs(result.quit.greenDelta)).toBeGreaterThanOrEqual(8)
      expect(result.cleanup).toBe(1)

      console.log(`evidence: ${join(EVIDENCE, 'shortcuts')}`)
    },
    { timeout: 240_000 },
  )

  test(
    'closing the first of three native tabs hands focus to the model-selected tab',
    async () => {
      await buildRenderer()
      const { result, code } = await runElectron('close-handoff')
      if (result.error !== undefined) {
        throw new Error(`${result.error}\nexit code: ${code}`)
      }
      expect(code).toBe(0)

      expect(result.closeHandoff.urls).toEqual([
        `${result.origin}/a`,
        `${result.origin}/b`,
        `${result.origin}/c`,
      ])
      expect(result.closeHandoff.focusedAfterFirst).toEqual([`${result.origin}/b`])
      expect(result.closeHandoff.modelAfterFirst).toEqual([
        `${result.origin}/b`,
        `${result.origin}/c`,
      ])
      expect(result.closeHandoff.modelAfterSecond).toEqual([`${result.origin}/c`])
      expect(result.closeHandoff.aliveAfterSecond).toEqual([`${result.origin}/c`])
    },
    { timeout: 180_000 },
  )
})
