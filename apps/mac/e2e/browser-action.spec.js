import { spawn } from 'node:child_process'

import { describe, expect, test } from 'bun:test'

import { expectToolReport } from './browser-action-tools-expect.js'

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
    'snapshots, acts by ref, fills, selects, follows a link and cancels on a live page',
    async () => {
      const result = await runElectron()
      if (result.error !== undefined) throw new Error(result.error)

      try {
        const origin = `http://127.0.0.1:${new URL(result.navigate.message.split(' — ')[1]).port}`
        expect(result.navigate.ok).toBe(true)
        expect(result.navigate.host).toBe(result.trueHost)
        expect(
          result.navigate.message.startsWith(`Now on Browser action fixture — ${origin}/app`),
        ).toBe(true)

        expect(result.snapshot.ok).toBe(true)
        expect(result.snapshot.message).toContain('Page: Browser action fixture')
        expect(result.snapshot.message).toContain(`URL: ${origin}/app`)
        expect(result.snapshot.message).toContain('- heading "Browser action fixture" [h1]')
        expect(result.snapshot.message).toContain('- navigation "Main" @e')
        expect(result.snapshot.message).toContain('link "Second page" @e')
        expect(result.snapshot.message).toContain('- main @e')
        expect(result.snapshot.message).toContain('textbox "Email" @e')
        expect(result.snapshot.message).toContain('textbox "Password" @e')
        expect(result.snapshot.message).toContain('checkbox "Remember me" @e')
        expect(result.snapshot.message).toContain('unchecked')
        expect(result.snapshot.message).toContain('combobox "Country" @e')
        expect(result.snapshot.message).toContain('value="United States"')
        expect(result.snapshot.message).not.toContain('main "Increment')
        expect(result.snapshot.message).toContain('button "Sign in" @e')
        expect(result.snapshot.message).toContain('clickable "Reveal details" @e')
        expect(result.snapshot.message).toContain('button "Far away" @e')
        expect(result.snapshot.message).not.toContain('Hidden text')
        expect(result.snapshot.message).not.toContain('Quiet text')
        expect(result.snapshot.message).not.toContain('Off screen')
        expect(result.full).toContain('- heading "Browser action fixture" [h1]')
        expect(result.full).toMatch(/text: [^\n]*Lower section/)
        expect(result.full).toContain('text: Off screen')
        expect(result.full).not.toContain('Hidden text')

        expect(result.screenshot.ok).toBe(true)
        expect(result.screenshot.signature).toBe('ffd8')
        expect(result.screenshot.bytes).toBeGreaterThan(1000)
        expect(result.screenshot.message).toBe(
          `Captured ${result.screenshot.size.width}x${result.screenshot.size.height} viewport`,
        )

        expect(result.click.ok).toBe(true)
        expect(result.click.message.startsWith('Clicked ')).toBe(true)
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

        expect(result.fill.ok).toBe(true)
        expect(
          result.fill.message.startsWith(`Filled ${result.refs.field}: value="hello@example.com".`),
        ).toBe(true)
        expect(result.filled).toBe('hello@example.com')
        expect(result.fillClear.message.startsWith(`Filled ${result.refs.field}: value="".`)).toBe(
          true,
        )
        expect(result.cleared).toBe('')
        expect(result.typeRef.ok).toBe(true)
        expect(result.typedRef).toBe('typed')

        expect(result.password.ok).toBe(true)
        expect(result.password.message).toContain(
          `Filled ${result.refs.secret} (password, 7 characters).`,
        )
        expect(result.password.message).not.toContain('hunter2')
        expect(result.passwordValue).toBe('hunter2')

        expect(result.select.ok).toBe(true)
        expect(result.select.message).toContain(`Selected "Canada" in ${result.refs.country}.`)
        expect(result.country).toBe('ca')

        expect(result.scrolledClick.scrollY).toBe(70)
        expect(result.scrolledClick.ok).toBe(true)
        expect(result.scrolledClick.after).toBe(result.scrolledClick.before + 1)

        expect(result.reveal.ok).toBe(true)
        expect(result.reveal.message).toContain('New on the page:')
        expect(result.reveal.message).toContain('button "Confirm" @e')
        expect(result.confirmShown).toBe(true)

        expect(result.shadow.ok).toBe(true)
        expect(
          result.shadow.message.startsWith(
            `Clicked ${result.refs.shadow} (button "Shadow action").`,
          ),
        ).toBe(true)
        expect(result.shadowClicks).toBe(1)

        expect(result.far.ok).toBe(true)
        expect(
          result.far.message.startsWith(`Clicked ${result.refs.far} (button "Far away").`),
        ).toBe(true)
        expect(result.farClicks).toBe(1)
        expect(result.farScroll.after).toBeGreaterThan(result.farScroll.before)

        expect(result.scrollY.after).toBeGreaterThan(result.scrollY.before)
        expect(result.scrollY.after).toBeGreaterThan(250)
        expect(result.scrollDebug.height).toBeGreaterThan(result.scrollDebug.viewport)
        expect(result.scrollDebug.wheels.length).toBeGreaterThan(0)

        expect(result.zoom.factor).toBe(2)
        expect(result.zoom.inspect).toBe(true)
        expect(result.zoom.click.ok).toBe(true)
        expect(result.zoom.click.clicks).toBe(result.zoom.clicksBefore + 1)
        expect(result.zoom.screenshot.ok).toBe(true)
        expect(result.zoom.screenshot.size.width).toBeLessThan(result.screenshot.size.width)
        expect(result.zoom.screenshot.message).toBe(
          `Captured ${result.zoom.screenshot.size.width}x${result.zoom.screenshot.size.height} viewport`,
        )

        expect(result.form.snapshot).toContain(
          `combobox "Business Type" @${result.form.business} value="-Select One-"`,
        )
        expect(result.form.snapshot).toContain('  - option "-Select One-" selected')
        expect(result.form.snapshot).toContain('  - option "Babysitting in Own Home"')
        expect(result.form.snapshot).toContain('  - option "Other Income"')
        expect(result.form.snapshot).toContain('option "Country 30"')
        expect(result.form.snapshot).not.toContain('option "Country 31"')
        expect(result.form.snapshot).toContain(
          `(15 more options: snapshot ref ${result.form.country} to list them all)`,
        )
        expect(result.form.scoped).toContain('option "Country 45"')
        expect(result.form.snapshot).toMatch(/textbox "Start date" @e\d+ value="12\/13\/2020"/)
        expect(result.form.snapshot).toMatch(/checkbox @e\d+ checked disabled/)
        expect(result.form.snapshot).toMatch(/clickable "Yes, I do" @e\d+/)
        expect(result.form.snapshot).not.toMatch(/clickable @e/)
        expect(result.form.snapshot).not.toContain('clickable @e')
        expect(result.form.guessed.ok).toBe(false)
        expect(result.form.guessed.message).toContain(
          `Ref ${result.form.business} has no option "self-employed". Pick one by its label: "-Select One-", "Babysitting in Home of Another"`,
        )
        expect(result.form.ambiguous.ok).toBe(false)
        expect(result.form.ambiguous.message).toBe(
          `"babysitting" matches several options in ${result.form.business}. Pick one by its label: "Babysitting in Home of Another", "Babysitting in Own Home".`,
        )
        expect(result.form.partial.ok).toBe(true)
        expect(result.form.partial.message).toContain(
          `Selected "Farming or Fishing" in ${result.form.business}.`,
        )
        expect(result.form.businessValue).toBe('v3')
        expect(result.form.clicked.message).toContain('- text: End date must be after 01/01/2019.')

        expectToolReport(result.tools)

        expect(result.large.navigateOk).toBe(true)
        expect(result.large.ref).toMatch(/^e\d+$/)
        expect(result.large.clickOk).toBe(true)
        expect(result.large.opened).toBe(1)
        expect(result.large.clickMs).toBeLessThan(8000)

        expect(result.nextPage.ok).toBe(true)
        expect(result.nextPage.message).toContain('(link "Second page").')
        expect(result.nextPage.message).toContain('\nNow on Second page — ')
        expect(result.nextPage.message).toContain('- heading "Second page" [h1]')
        expect(result.nextLocation).toBe('/next')

        expect(result.frames.snapshot).toContain('iframe "Same frame" @e')
        expect(result.frames.snapshot).toContain('iframe "Cross frame" @e')
        expect(result.frames.snapshot).toContain('button "Same action" @e')
        expect(result.frames.snapshot).toContain('button "Cross action" @e')
        expect(result.frames.snapshot).toContain('textbox "Frame field" @e')
        expect(result.frames.stable).toBe(true)

        expect(result.frames.sameClick.ok).toBe(true)
        expect(
          result.frames.sameClick.message.startsWith(
            `Clicked ${result.frames.sameButton} (button "Same action").`,
          ),
        ).toBe(true)
        expect(result.frames.sameAfterHasClick).toBe(true)
        expect(result.frames.crossClick.ok).toBe(true)
        expect(
          result.frames.crossClick.message.startsWith(
            `Clicked ${result.frames.crossButton} (button "Cross action").`,
          ),
        ).toBe(true)
        expect(result.frames.crossAfterHasClick).toBe(true)
        expect(result.frames.sameFill.ok).toBe(true)
        expect(
          result.frames.sameFill.message.startsWith(
            `Filled ${result.frames.sameField}: value="same words".`,
          ),
        ).toBe(true)
        expect(result.frames.crossFill.ok).toBe(true)
        expect(
          result.frames.crossFill.message.startsWith(
            `Filled ${result.frames.crossField}: value="cross words".`,
          ),
        ).toBe(true)

        expect(result.frames.crossType.ok).toBe(true)
        expect(result.frames.crossType.message).toContain('value="cross words!"')

        expect(result.frames.detached).toBe(false)
        expect(result.frames.recovered.ok).toBe(true)
        expect(result.frames.recovered.hasFrame).toBe(true)
        expect(result.frames.recovered.click.ok).toBe(true)
        expect(result.frames.stale.ok).toBe(false)
        expect(result.frames.stale.message).toBe(
          `Ref ${result.frames.sameButton} is no longer on the page. Take a new snapshot.`,
        )

        expect(result.hidden.snapshot.ok).toBe(true)
        expect(result.hidden.snapshot.hasIncrement).toBe(true)
        expect(result.hidden.click.ok).toBe(true)
        expect(result.hidden.click.after).toBe(result.hidden.click.before + 1)
        expect(result.hidden.fill).toEqual({ ok: true, value: 'hidden@example.com' })
        expect(result.hidden.press.ok).toBe(true)
        expect(result.hidden.press.submits).toBe(1)
        expect(result.hidden.screenshot.ok).toBe(true)
        expect(result.hidden.screenshot.signature).toBe('ffd8')
        expect(result.hidden.screenshot.bytes).toBeGreaterThan(1000)
        expect(result.hidden.screenshot.message).toMatch(/^Captured \d+x\d+ viewport$/)

        expect(result.background.tabId.startsWith('tab-')).toBe(true)
        expect(result.background.viewport.width).toBeGreaterThan(0)
        expect(result.background.screenshot.message).toBe(
          `Captured ${result.background.viewport.width}x${result.background.viewport.height} viewport`,
        )
        expect(result.background.click).toEqual({ ok: true, clicks: 1 })
        expect(result.background.screenshot.ok).toBe(true)
        expect(result.background.screenshot.signature).toBe('ffd8')
        expect(result.background.screenshot.bytes).toBeGreaterThan(1000)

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
