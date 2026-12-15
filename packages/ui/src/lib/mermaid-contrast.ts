import Color, { type ColorInstance } from 'color'

import { semantic } from '../tokens/semantic'

const LABEL_COLORS = [semantic.light.foreground, semantic.dark.foreground, '#000000', '#ffffff']
const MIN_CONTRAST = 4.5

const opaqueColor = (value: string): ColorInstance | undefined => {
  if (!value) return undefined
  try {
    const color = Color(value)
    return color.alpha() === 1 ? color : undefined
  } catch {
    return undefined
  }
}

export const mermaidWithReadableLabels = (svg: string): string => {
  if (typeof document === 'undefined' || !svg.includes('label-container')) return svg
  const template = document.createElement('template')
  template.innerHTML = svg
  let changed = false
  for (const shape of template.content.querySelectorAll<SVGElement>(
    '.node .label-container[style]',
  )) {
    if (shape.style.getPropertyPriority('fill') !== 'important') continue
    const fill = opaqueColor(shape.style.getPropertyValue('fill'))
    const node = shape.closest<SVGGElement>('g.node')
    if (!fill || !node) continue
    const label = node.querySelector<HTMLElement | SVGElement>('.nodeLabel')
    const authored = label?.style.color ?? ''
    const ink = [authored, ...LABEL_COLORS].find((value) => {
      const color = opaqueColor(value)
      return color && fill.contrast(color) >= MIN_CONTRAST
    })
    if (!ink) continue
    if (authored && authored !== ink) label?.style.removeProperty('color')
    node.style.setProperty('--foreground', ink)
    changed = true
  }
  return changed ? template.innerHTML : svg
}
