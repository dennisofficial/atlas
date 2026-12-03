import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { POD_SECTION_SHAPE, POD_SECTION_SHAPES } from '../pod-metrics.fixtures'
import { PodSection, type PodSectionProps } from '../pod-section'
import { EPodState } from '../pod-status'

const BASE: PodSectionProps = {
  state: EPodState.Running,
  shape: POD_SECTION_SHAPE,
  shapes: POD_SECTION_SHAPES,
  commandRamLimitGb: 7,
  series: [{ t: 1, cpu: 35, ramGb: 2.5, diskUsedGb: 12, diskLimitGb: 20 }],
}

function htmlOf(overrides: Partial<PodSectionProps> = {}): string {
  return renderToStaticMarkup(<PodSection {...BASE} {...overrides} />)
}

describe('pod section vertical layout', () => {
  it('gives each metric row its own spark between the label and the value', () => {
    const html = htmlOf()
    const cpu = html.indexOf('>CPU</span>')
    const cpuSpark = html.indexOf('aria-label="CPU over the last 15 minutes"')
    expect(cpu).toBeLessThan(cpuSpark)
    expect(cpuSpark).toBeLessThan(html.indexOf('35%'))
    expect(html).toContain('aria-label="RAM over the last 15 minutes"')
    expect(html).toContain('aria-label="Disk over the last 15 minutes"')
    expect(html).not.toContain('relative h-8 w-full')
  })

  it('keeps the whole RAM value visible without truncation or a command-limit line', () => {
    const html = htmlOf()
    const value = html.match(/<span class="([^"]*)">2\.5 \/ 16 GB<\/span>/)
    expect(html).not.toContain('commands ≤')
    expect(html).not.toContain('·')
    expect(value).not.toBeNull()
    expect(value?.[1]).toContain('tabular-nums')
    expect(value?.[1]).toContain('wrap-anywhere')
    expect(value?.[1]).not.toMatch(/truncate|line-clamp|overflow-hidden|whitespace-nowrap/)
  })

  it('gives idle and unavailable charts the same full-width space above the list', () => {
    for (const overrides of [
      { state: EPodState.Stopped },
      { series: [] },
      { series: [], usageUnavailable: true },
    ]) {
      const html = htmlOf(overrides)
      expect(html).toContain('flex h-8 w-full')
      expect(html.indexOf('role="img"')).toBeLessThan(html.indexOf('>CPU</span>'))
    }
  })

  it('shows the current disk size on the trigger after the disk value, like the pod size', () => {
    const html = htmlOf({ diskGrow: true })
    const trigger = html.match(/<button[^>]*aria-label="Disk size"[^>]*>/)?.[0]
    expect(trigger).not.toContain('data-variant="ghost"')
    expect(html.indexOf('12 / 20 GB')).toBeLessThan(html.indexOf('aria-label="Disk size"'))
    expect(html).toMatch(/data-slot="select-value"[^>]*>20 GB<\/span>/)
  })

  it('puts throttling on the CPU line and memory kills on the RAM line so nothing below shifts', () => {
    const html = htmlOf({ throttled: true, oomEvents: 5 })
    const cpu = html.indexOf('>CPU</span>')
    const ram = html.indexOf('>RAM</span>')
    const disk = html.indexOf('>Disk</span>')
    const throttled = html.indexOf('Throttled')
    const kills = html.indexOf('5 out-of-memory kills')
    expect(cpu).toBeLessThan(throttled)
    expect(throttled).toBeLessThan(ram)
    expect(ram).toBeLessThan(kills)
    expect(kills).toBeLessThan(disk)
    expect(html).toContain('animate-in fade-in-0')
  })

  it('keeps the spark slot on every row while idle so the values do not shift', () => {
    const html = htmlOf({ state: EPodState.Parked })
    expect(html.match(/data-slot="pod-row-spark"/g)).toHaveLength(3)
    expect(html).not.toContain('over the last 15 minutes')
  })

  it('aligns the resize status with the metric labels', () => {
    const html = htmlOf({ throttled: true, oomEvents: 1 })
    expect(html).toContain('<div class="empty:hidden">')
    expect(html).not.toContain('pl-4 empty:hidden')
  })
})
