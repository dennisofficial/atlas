import { dirname, join, sep } from 'node:path'

import { describe, expect, it } from 'bun:test'
import { compile } from '@tailwindcss/node'
import { Scanner } from '@tailwindcss/oxide'

const cssPath = join(import.meta.dir, '../../../app/globals.css')
const toolCardsDir = join(import.meta.dir, '../../../../../..', 'packages/tool-cards/src')

const build = async (): Promise<{ candidates: string[]; files: string[]; css: string }> => {
  const input = await Bun.file(cssPath).text()
  const compiled = await compile(input, { base: dirname(cssPath), onDependency: () => {} })
  const scanner = new Scanner({ sources: compiled.sources })
  const candidates = scanner.scan()
  return { candidates, files: scanner.scannedFiles, css: compiled.build(candidates) }
}

describe('the web tailwind input scans the tool cards', () => {
  it('reads every tool-card source', async () => {
    const { files } = await build()
    const cards = files.filter((file) => file.startsWith(`${toolCardsDir}${sep}`))
    expect(cards.length).toBeGreaterThan(0)
  })

  it('generates the utilities that only the cards use', async () => {
    const { candidates, css } = await build()
    expect(candidates).toContain('starting:grid-rows-[0fr]')
    expect(css).toContain('.grid-rows-\\[1fr\\]')
    expect(css).toContain('.starting\\:grid-rows-\\[0fr\\]')
    expect(css).toContain('.transition-\\[grid-template-rows\\]')
    expect(css).toContain('.focus-visible\\:ring-3')
    expect(css).toContain('.has-\\[\\[data-status\\=error\\]\\]\\:text-destructive')
  })
})
