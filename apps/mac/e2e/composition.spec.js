import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { describe, expect, test } from 'bun:test'

const HERE = import.meta.dirname
const APP = dirname(HERE)
const WEB = join(APP, '../../apps/web')
const RENDERER = join(WEB, 'src/features/desktop/__tests__/browser-composition-renderer.tsx')
const MAIN = join(HERE, 'composition-main.js')
const WORK = join(tmpdir(), `atlas-browser-e2e-${process.pid}`)
const EVIDENCE = process.env.ATLAS_BROWSER_EVIDENCE ?? join(WORK, 'evidence')
const KEYBOARD = join(WORK, 'type-keys')
const SLOT = { x: 560, y: 120, width: 700, height: 480 }
const CARD_GREEN = { min: 145, max: 180 }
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
  })
  if (!build.success) throw new Error(build.logs.map(String).join('\n'))
  copyFileSync(join(HERE, 'composition-host.html'), join(WORK, 'host.html'))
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

async function runElectron() {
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
    },
  })
  child.on('close', () => xvfb?.server.kill('SIGKILL'))
  const out = []
  const err = []
  child.stdout.on('data', (chunk) => out.push(chunk))
  child.stderr.on('data', (chunk) => err.push(chunk))
  const timer = setTimeout(() => child.kill('SIGKILL'), 180_000)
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
  return {
    result: JSON.parse(report.slice('RESULT '.length)),
    code,
    stdout,
    stderr: Buffer.concat(err).toString(),
  }
}

describe.skipIf(!ENABLED)('native browser composition', () => {
  test(
    'host React overlay, hole, toast, portal and tooltip paint above a live webpage',
    async () => {
      await buildRenderer()
      const { result, code } = await runElectron()
      mkdirSync(EVIDENCE, { recursive: true })
      writeFileSync(join(EVIDENCE, 'report.json'), JSON.stringify(result, null, 1))
      if (result.error !== undefined) throw new Error(`${result.error}\n${code}`)

      expect(Math.abs(result.closed.header - 28)).toBeLessThanOrEqual(3)
      expect(Math.abs(result.closed.chrome - 48)).toBeLessThanOrEqual(3)
      expect(result.closed.browser).toBeGreaterThan(170)
      expect(result.closed.animation).toBeGreaterThanOrEqual(6)

      expect(result.browserInput.clicks).toBeGreaterThanOrEqual(1)
      expect(result.browserInput.field).toBe('abc')
      expect(result.browserInput.scrollY).toBeGreaterThan(0)
      expect(result.browserInput.active).toBe('field')
      expect(result.browserInput.atScroll.scrollY).toBeGreaterThan(0)
      expect(result.browserInput.focused).toBe(true)
      expect(result.browserInput.nativeKeys).toContain('ArrowDown')

      expect(result.focusReturn.opened.host.open).toBe(true)
      expect(result.focusReturn.opened.overlay).toBe(true)
      expect(result.focusReturn.escaped.host.open).toBe(false)
      expect(result.focusReturn.escaped.overlay).toBe(false)
      expect(result.focusReturn.escaped.browserFocused).toBe(true)
      expect(result.focusReturn.escaped.pageFocused).toBe(true)
      expect(result.focusReturn.typed.field).toBe('abcz')

      expect(result.opened.host.open).toBe(true)
      expect(result.opened.overlay).toBe(true)
      expect(result.opened.host.clip[0]?.startsWith('path(')).toBe(true)
      expect(Math.abs(result.opened.host.slot.x - SLOT.x)).toBeLessThanOrEqual(1)
      expect(Math.abs(result.opened.host.slot.y - SLOT.y)).toBeLessThanOrEqual(1)

      const ratio = result.open.browser / result.closed.browser
      expect(ratio).toBeGreaterThan(0.2)
      expect(ratio).toBeLessThan(0.85)
      expect(result.open.browser).toBeGreaterThan(0)
      expect(result.open.overCard).toBeGreaterThanOrEqual(CARD_GREEN.min)
      expect(result.open.overCard).toBeLessThanOrEqual(CARD_GREEN.max)
      expect(result.open.header).toBeLessThan(60)
      expect(result.open.chrome).toBeLessThan(60)
      expect(result.open.animation).toBeGreaterThanOrEqual(4)

      expect(result.hostTyping.field).toBe('hello')
      expect(result.hostTyping.nativeKeys.slice(-5)).toEqual(['h', 'e', 'l', 'l', 'o'])
      expect(result.headerClick.header).toBeGreaterThanOrEqual(1)
      expect(result.reopenedForBackdrop.open).toBe(true)
      expect(result.backdropClick.host.backdrop).toBeGreaterThanOrEqual(1)
      expect(result.reopenedForEscape.open).toBe(true)
      expect(result.backdropClick.browser.clicks).toBe(result.browserInput.clicks)

      expect(result.escape.host.open).toBe(false)
      expect(result.escape.overlay).toBe(false)
      expect(result.escape.browserFocused).toBe(false)
      expect(result.escape.host.active).toBe('host-open-modal')
      expect(result.escape.browser.field).toBe('abcz')
      expect(result.escape.loads).toBe(1)

      expect(result.closedAgain.browser.clicks).toBeGreaterThan(result.browserInput.clicks)
      expect(result.closedAgain.frame).toBeGreaterThan(170)

      expect(result.flips.overlayCommands).toBe(50)
      expect(result.flips.ids).toEqual([result.escape.id])
      expect(result.flips.origins.length).toBe(1)
      expect(result.flips.live).toBe(true)
      expect(result.flips.ticks).toBeGreaterThan(0)
      expect(result.flips.frame).toBeGreaterThan(170)

      expect(result.sheet.alone.overlay).toBe(false)
      expect(result.sheet.alone.green).toBeGreaterThan(170)
      expect(result.sheet.alone.browser.field).toBe('abczs')
      expect(result.sheet.modal.overlay).toBe(true)
      expect(result.sheet.modal.green).toBeGreaterThan(60)
      expect(result.sheet.modal.green).toBeLessThan(170)
      expect(result.sheet.modal.card).toBeGreaterThanOrEqual(CARD_GREEN.min)
      expect(result.sheet.modal.animation).toBeGreaterThanOrEqual(4)
      expect(result.sheet.closed.overlay).toBe(false)
      expect(result.sheet.closed.green).toBeGreaterThan(170)

      if (process.platform === 'darwin') {
        const overlay = result.overlays
        expect(overlay.toast.rect).not.toBeNull()
        expect(overlay.toast.red).toBe(true)
        expect(overlay.toast.green).toBe(true)
        expect(overlay.toast.raised).toBe(true)
        expect(overlay.toast.typingBefore).toBe('ab')
        expect(overlay.toast.typingAfter).toBe('abcd')
        expect(overlay.toast.browserFocused).toBe(true)
        expect(overlay.toast.pageAfter).toBeGreaterThan(overlay.toast.pageBefore)
        expect(overlay.toast.scrollAfter).toBeGreaterThan(overlay.toast.scrollBefore)
        expect(overlay.toast.toastClicksAfter).toBe(overlay.toast.toastClicksBefore + 1)
        expect(overlay.toast.pageAfterToastClick).toBe(overlay.toast.pageAfter)
        expect(overlay.release.released).toBe(true)
        expect(overlay.portal.blue).toBe(true)
        expect(overlay.portal.green).toBe(true)
        expect(overlay.tooltip.yellow).toBe(true)
        expect(overlay.tooltip.passAfter).toBeGreaterThan(overlay.tooltip.passBefore)
        expect(overlay.final.after).toBeGreaterThan(overlay.final.before)
      }

      expect(result.resize.cover).toEqual(SLOT)
      expect(result.resize.coverBefore).toEqual(SLOT)
      expect(result.resize.host.width).toBe(result.resize.content.width)
      expect(result.resize.host.height).toBe(result.resize.content.height)
      expect(result.resize.content.width).toBeGreaterThan(0)
      expect(result.resize.content.height).toBeGreaterThan(0)
      expect(result.resize.frame).toBeGreaterThan(170)

      console.log(`evidence: ${EVIDENCE}`)
    },
    { timeout: 240_000 },
  )
})
