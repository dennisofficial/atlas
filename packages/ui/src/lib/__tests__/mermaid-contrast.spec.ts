import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, describe, expect, it } from 'bun:test'

import { semantic } from '../../tokens/semantic'

GlobalRegistrator.register()
const { mermaidWithReadableLabels } = await import('../mermaid-contrast')

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

const nodeSvgOf = (shape: string): string =>
  `<svg id="d" xmlns="http://www.w3.org/2000/svg"><g class="node default">${shape}<g class="label"><foreignObject><div><span class="nodeLabel"><p>Test</p></span></div></foreignObject></g></g></svg>`

const polygon = (fill: string): string =>
  `<polygon class="label-container" style="${fill};stroke:#f00 !important"></polygon>`

const rect = (fill: string): string =>
  `<rect class="basic label-container" style="${fill};stroke:#f00 !important"></rect>`

describe('mermaidWithReadableLabels', () => {
  it('pins a dark ink on a node painted pale by an inline !important fill', () => {
    const svg = nodeSvgOf(polygon('fill:#ffdddd !important'))

    const result = mermaidWithReadableLabels(svg)

    expect(result).toContain(`--foreground: ${semantic.light.foreground}`)
    expect(result).toContain('fill:#ffdddd !important')
  })

  it('pins the ink on a classDef rect too, and keeps its stroke', () => {
    const svg = nodeSvgOf(rect('fill:#ffdddd !important'))

    const result = mermaidWithReadableLabels(svg)

    expect(result).toContain(`--foreground: ${semantic.light.foreground}`)
    expect(result).toContain('stroke:#f00 !important')
  })

  it('ignores a fill that loses to the theme CSS', () => {
    const svg = nodeSvgOf(rect('fill:#ffdddd'))
    expect(mermaidWithReadableLabels(svg)).toBe(svg)
  })

  it('picks the light scheme ink for a dark fill', () => {
    const svg = nodeSvgOf(rect('fill:#1b1b1b !important'))

    const result = mermaidWithReadableLabels(svg)

    expect(result).toContain(`--foreground: ${semantic.dark.foreground}`)
  })

  it('falls back to white on a midtone fill that no token reads on', () => {
    const svg = nodeSvgOf(rect('fill:#cc3333 !important'))

    const result = mermaidWithReadableLabels(svg)

    expect(result).toContain('--foreground: #ffffff')
  })

  it('applies a readable authored colour to the paragraph as well as the span', () => {
    const svg = nodeSvgOf(rect('fill:#ffdddd !important')).replace(
      '<span class="nodeLabel">',
      '<span class="nodeLabel" style="color:#661111 !important">',
    )

    const result = mermaidWithReadableLabels(svg)

    expect(result).toContain('--foreground: #661111')
  })

  it('drops an authored nodeLabel colour that does not read on the fill', () => {
    const svg = nodeSvgOf(rect('fill:#ffdddd !important')).replace(
      '<span class="nodeLabel">',
      '<span class="nodeLabel" style="color:#ffdddd !important">',
    )

    const result = mermaidWithReadableLabels(svg)

    expect(result).not.toContain('color:#ffdddd')
    expect(result).toContain(`--foreground: ${semantic.light.foreground}`)
  })

  it('leaves an unstyled node alone', () => {
    const svg = nodeSvgOf('<polygon class="label-container"></polygon>')

    expect(mermaidWithReadableLabels(svg)).toBe(svg)
  })

  it('leaves a translucent fill alone', () => {
    const svg = nodeSvgOf(rect('fill:#ffdddd80 !important'))

    expect(mermaidWithReadableLabels(svg)).toBe(svg)
  })

  it('leaves a fill it cannot read alone', () => {
    const svg = nodeSvgOf(rect('fill:url(#gradient) !important'))

    expect(mermaidWithReadableLabels(svg)).toBe(svg)
  })

  it('leaves markup that is not a diagram alone', () => {
    expect(mermaidWithReadableLabels('not an svg')).toBe('not an svg')
  })
})
