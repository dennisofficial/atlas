import { describe, expect, it } from 'bun:test'

const css = await Bun.file(new URL('../../../app/desktop.css', import.meta.url)).text()
const flat = css.replace(/\s+/g, ' ')

const blockOf = (selector: string): string => {
  const start = css.indexOf(selector)
  if (start === -1) throw new Error(`${selector} is missing from desktop.css`)
  return css.slice(start, css.indexOf('}', start))
}

describe('desktop.css titlebar band', () => {
  it('builds the titlebar band out of the traffic light geometry', () => {
    expect(flat).toContain('--desktop-traffic-light-size: calc(var(--spacing) * 3)')
    expect(flat).toContain('--desktop-traffic-light-inset: calc(var(--spacing) * 2.75)')
    expect(flat).toContain(
      '--desktop-titlebar-height: calc( var(--desktop-traffic-light-inset) * 2 + var(--desktop-traffic-light-size) )',
    )
  })

  it('centres the wordmark in that band instead of nudging it into place', () => {
    const wordmark = blockOf(
      'html[data-desktop]:not([data-fullscreen])\n  [data-slot="sidebar"]:not([data-state="collapsed"])\n  [data-desktop-wordmark] {',
    )
    expect(wordmark).toContain('height: var(--desktop-titlebar-height)')
    expect(wordmark).not.toMatch(/^\s*top:/m)
    expect(wordmark).not.toContain('position: relative')
  })

  it('keeps the right-edge inset on the header beside an expanded sidebar', () => {
    const header = blockOf('  ~ [data-slot="sidebar-inset"]\n  header[data-chrome="titlebar"] {')
    expect(header).toContain('padding-left: calc(var(--spacing) * 4)')
  })

  it('hides the wordmark and its traffic light inset while the window is full screen', () => {
    const hidden = blockOf('[data-desktop-wordmark] {')
    expect(hidden).toContain('display: none')
    expect(css).not.toMatch(/html\[data-desktop\] \[data-desktop-wordmark\]/)
  })

  it('drops the drag strip while the window is full screen so it cannot swallow clicks', () => {
    const strip = blockOf('html[data-fullscreen] [data-desktop-drag-strip] {')
    expect(strip).toContain('display: none')
  })
})
