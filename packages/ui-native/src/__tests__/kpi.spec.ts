import { kpiFenceOf } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { trendPlacesOf, trendPointsOf } from '../kpi-trend'
import { kpiReadingOf } from '../markdown/kpi-reading'
import { EMdBlock, parseMarkdown } from '../markdown/parse'

const body = JSON.stringify({
  label: 'CI time on a PR',
  better: 'lower',
  points: [{ at: '2027-01-01', value: 6.7 }],
})

const readingOf = (markdown: string, { streaming = true } = {}) => {
  const [block] = parseMarkdown(markdown)
  return block?.type === EMdBlock.Code
    ? kpiReadingOf({ block, read: kpiFenceOf, streaming })
    : undefined
}

describe('kpiReadingOf', () => {
  it('reads a kpi fence into cards', () => {
    expect(readingOf(`\`\`\`kpi\n${body}\n\`\`\``)).toMatchObject({
      kpis: [{ label: 'CI time on a PR', value: '6.7' }],
    })
  })

  it('waits on an open fence', () => {
    expect(readingOf('```kpi\n[{"label":"A",')).toEqual({ pending: 1 })
  })

  it('shows a fence that a finished message never closed as code', () => {
    expect(readingOf('```kpi\n[{"label":"A",', { streaming: false })).toBeNull()
  })

  it('still reads a whole body that a finished message never closed', () => {
    expect(readingOf(`\`\`\`kpi\n${body}`, { streaming: false })).toMatchObject({
      kpis: [{ value: '6.7' }],
    })
  })

  it('leaves an unreadable body and any other language as code', () => {
    expect(readingOf('```kpi\nnot json\n```')).toBeNull()
    expect(readingOf(`\`\`\`json\n${body}\n\`\`\``)).toBeNull()
    expect(readingOf(`\`\`\`\n${body}\n\`\`\``)).toBeNull()
  })

  it('leaves code alone where no reader is given', () => {
    const [block] = parseMarkdown(`\`\`\`kpi\n${body}\n\`\`\``)

    if (block?.type !== EMdBlock.Code) throw new Error('expected a code block')
    expect(kpiReadingOf({ block, read: undefined, streaming: false })).toBeNull()
  })
})

describe('native markdown streaming wiring', () => {
  const sourceOf = (path: string): string => readFileSync(join(import.meta.dir, path), 'utf8')

  it('hands the streaming state of the message to the kpi dispatch', () => {
    expect(sourceOf('../markdown/markdown.tsx')).toContain(
      '<KpiStreamingContext.Provider value={streaming}>',
    )
    expect(sourceOf('../markdown/kpi-fence.tsx')).toContain(
      'const streaming = useContext(KpiStreamingContext)',
    )
  })

  it('takes the streaming state from the row wherever a reply is drawn', () => {
    const row = sourceOf('../../../../apps/mobile/src/thread/components/message-row.tsx')
    const atlas = row.slice(
      row.indexOf('row.author === EMessageAuthor.Atlas'),
      row.indexOf('if (row.command !== undefined)'),
    )

    expect(atlas.match(/<Markdown\b/g)).toHaveLength(2)
    expect(atlas.match(/streaming=\{row\.streaming\}/g)).toHaveLength(2)
  })
})

describe('trendPointsOf', () => {
  it('spreads the readings across the width, high at the top', () => {
    expect(trendPointsOf({ trend: [1, 0.5, 0], width: 64, height: 24, inset: 2 })).toBe(
      '0,2 32,12 64,22',
    )
  })

  it('keeps both ends inside the drawing when a dot marks the last point', () => {
    const places = trendPlacesOf({ trend: [1, 0], width: 64, height: 24, inset: 2, insetX: 3 })

    expect(places).toEqual([
      { x: 3, y: 2 },
      { x: 61, y: 22 },
    ])
  })
})
