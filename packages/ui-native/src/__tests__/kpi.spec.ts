import { kpiFenceOf } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { trendPointsOf } from '../kpi-trend'
import { kpiReadingOf } from '../markdown/kpi-reading'
import { EMdBlock, parseMarkdown } from '../markdown/parse'

const body = JSON.stringify({
  label: 'CI time on a PR',
  better: 'lower',
  points: [{ at: '2027-01-01', value: 6.7 }],
})

const readingOf = (markdown: string) => {
  const [block] = parseMarkdown(markdown)
  return block?.type === EMdBlock.Code ? kpiReadingOf({ block, read: kpiFenceOf }) : undefined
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

  it('leaves an unreadable body and any other language as code', () => {
    expect(readingOf('```kpi\nnot json\n```')).toBeNull()
    expect(readingOf(`\`\`\`json\n${body}\n\`\`\``)).toBeNull()
    expect(readingOf(`\`\`\`\n${body}\n\`\`\``)).toBeNull()
  })

  it('leaves code alone where no reader is given', () => {
    const [block] = parseMarkdown(`\`\`\`kpi\n${body}\n\`\`\``)

    if (block?.type !== EMdBlock.Code) throw new Error('expected a code block')
    expect(kpiReadingOf({ block, read: undefined })).toBeNull()
  })
})

describe('trendPointsOf', () => {
  it('spreads the readings across the width, high at the top', () => {
    expect(trendPointsOf({ trend: [1, 0.5, 0], width: 64, height: 24, inset: 2 })).toBe(
      '0,2 32,12 64,22',
    )
  })
})
