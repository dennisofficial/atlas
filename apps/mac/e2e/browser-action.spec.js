import { spawn } from 'node:child_process'

import { describe, expect, test } from 'bun:test'

const HERE = import.meta.dirname
const APP = `${HERE}/..`
const MAIN = `${HERE}/browser-action-main.js`
const ENABLED = process.env.ATLAS_BROWSER_E2E === '1'

async function runElectron() {
  const { default: electronPath } = await import('electron')
  const flags = process.getuid?.() === 0 ? ['--no-sandbox'] : []
  const command = electronPath
  const args = [...flags, MAIN]
  const child =
    process.platform === 'linux' && process.env.DISPLAY === undefined
      ? spawn('xvfb-run', ['-a', '-s', '-screen 0 1280x900x24', command, ...args], { cwd: APP })
      : spawn(command, args, { cwd: APP })
  const out = []
  const err = []
  child.stdout.on('data', (chunk) => out.push(chunk))
  child.stderr.on('data', (chunk) => err.push(chunk))
  const timer = setTimeout(() => child.kill('SIGKILL'), 120_000)
  const code = await new Promise((resolve) => child.on('close', resolve))
  clearTimeout(timer)
  const stdout = Buffer.concat(out).toString()
  const line = stdout
    .split('\n')
    .filter((entry) => entry.startsWith('RESULT '))
    .at(-1)
  if (line === undefined) {
    throw new Error(`electron printed no RESULT (exit ${code})\n${stdout}\n${Buffer.concat(err)}`)
  }
  return JSON.parse(line.slice('RESULT '.length))
}

describe.skipIf(!ENABLED)('native browser actions', () => {
  test(
    'inspects, clicks, types, presses, scrolls, zooms and cancels on a live page',
    async () => {
      const result = await runElectron()
      if (result.error !== undefined) throw new Error(result.error)

      expect(result.navigate).toEqual({ ok: true, message: 'Page loaded', host: result.trueHost })
      expect(result.inspect.ok).toBe(true)
      expect(result.inspect.message).toContain('Browser action fixture')
      expect(result.inspectTargets).toEqual(result.geometry)
      expect(result.inspect.message).not.toContain('Off screen')
      expect(result.inspect.message).not.toContain('Hidden text')
      expect(result.inspect.message).toContain('button "Clipped" at 3, 85')
      expect(result.scrolledText).not.toContain('Increment')
      expect(result.scrolledText).toContain('Lower section')

      expect(result.screenshot.ok).toBe(true)
      expect(result.screenshot.signature).toBe('ffd8')
      expect(result.screenshot.bytes).toBeGreaterThan(1000)
      expect(result.screenshot.message).toBe(
        `Captured ${result.screenshot.size.width}x${result.screenshot.size.height} viewport`,
      )

      expect(result.click.ok).toBe(true)
      expect(result.click.pointer).toEqual([
        { phase: 'move', x: result.geometry.button.x, y: result.geometry.button.y },
        { phase: 'click', x: result.geometry.button.x, y: result.geometry.button.y },
      ])
      expect(result.click.clicks).toBe(1)

      expect(result.type.ok).toBe(true)
      expect(result.focused).toBe('field')
      expect(result.field).toBe('hello')
      expect(result.press.ok).toBe(true)
      expect(result.keys).toContain('Enter')
      expect(result.keys).toContain('Escape')
      expect(result.submits).toBe(1)
      expect(result.control).toEqual({
        escape: true,
        afterEscape: { human: false },
        taken: { human: true },
        blocked: false,
        released: { human: false },
        resumed: true,
        events: ['start', 'end', 'control', 'control', 'start', 'move', 'end'],
      })

      try {
        if (result.scrollY.after <= result.scrollY.before) {
          throw new Error('scroll did not move')
        }
        expect(result.scrollY.after).toBeGreaterThan(result.scrollY.before)
        expect(result.scrollY.after).toBeGreaterThan(250)
        expect(result.scrollDebug.height).toBeGreaterThan(result.scrollDebug.viewport)
        expect(result.scrollDebug.wheels.length).toBeGreaterThan(0)

        expect(result.zoom.factor).toBe(2)
        expect(result.zoom.inspect).toBe(true)
        expect(Math.abs(result.zoom.target.x - result.geometry.button.x)).toBeLessThanOrEqual(2)
        expect(Math.abs(result.zoom.target.y - result.geometry.button.y)).toBeLessThanOrEqual(2)
        expect(result.zoom.click.ok).toBe(true)
        expect(result.zoom.click.clicks).toBe(result.zoom.clicksBefore + 1)
        expect(result.zoom.screenshot.ok).toBe(true)
        expect(result.zoom.screenshot.size.width).toBeLessThan(result.screenshot.size.width)
        expect(result.zoom.screenshot.message).toBe(
          `Captured ${result.zoom.screenshot.size.width}x${result.zoom.screenshot.size.height} viewport`,
        )

        expect(result.abortedBefore).toEqual({ ok: false, message: 'Cancelled' })
        expect(result.abortedDuring).toEqual({ ok: false, message: 'Cancelled' })
        expect(result.abort.after).toBe(result.abort.before)
        expect(result.destroyed).toEqual({
          ok: false,
          message: 'The browser tab is not available',
        })
      } catch (error) {
        throw new Error(`${error.message}\nRESULT ${JSON.stringify(result)}`)
      }
    },
    { timeout: 130_000 },
  )
})
