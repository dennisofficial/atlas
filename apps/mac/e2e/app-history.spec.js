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
const WORK = join(tmpdir(), `atlas-app-history-e2e-${process.pid}`)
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
      ATLAS_SHORTCUT_SCENARIO: scenario,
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

describe.skipIf(!ENABLED)('real OS app history and the close ladder', () => {
  test(
    'physical mouse Back/Forward and Cmd brackets move the app history once, the guest keeps its own, and repeated CmdW closes file then panel then session',
    async () => {
      await buildRenderer()
      const { result, code } = await runElectron('app-history')
      if (result.error !== undefined) {
        throw new Error(`${result.error}\nexit code: ${code}`)
      }
      expect(code).toBe(0)
      const history = result.appHistory

      expect(history.start.path).toBe('/threads')
      expect(history.opened.path).toBe('/sessions/s1')
      expect(history.opened.historyLength).toBe(history.start.historyLength + 1)

      expect(history.ladder.afterFile).toMatchObject({
        path: '/sessions/s1',
        fileOpen: false,
        tab: 'files',
        collapsed: false,
      })
      expect(history.ladder.routeAfterFile.path).toBe('/sessions/s1')
      expect(history.ladder.afterDetails).toMatchObject({
        path: '/sessions/s1',
        collapsed: true,
        tab: 'details',
        detailsOpen: true,
        sheetOpen: true,
      })
      expect(history.ladder.afterDeselect.path).toBe('/threads')
      expect(history.ladder.counters).toMatchObject({ deselects: 1, fileCloses: 1 })

      expect(history.keyboard.back.path).toBe('/sessions/s1')
      expect(history.keyboard.forward.path).toBe('/threads')
      expect(history.keyboard.back.historyLength).toBe(history.keyboard.forward.historyLength)

      expect(history.mouse.back.path).toBe('/sessions/s1')
      expect(history.mouse.forward.path).toBe('/sessions/s1/threads/t1')
      expect(history.mouse.back.historyLength).toBe(history.mouse.before.historyLength)
      expect(history.mouse.forward.historyLength).toBe(history.mouse.before.historyLength)

      expect(history.guest.appAfter).toBe(history.guest.appBefore)
      expect(history.guest.before).toContain('/b')
      expect(history.windowVisible).toBe(true)

      console.log(`evidence: ${join(EVIDENCE, 'shortcuts')}`)
    },
    { timeout: 240_000 },
  )
})
