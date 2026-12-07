import { describe, expect, it } from 'bun:test'

import { markdownImagesOf } from '../markdown/images'

describe('markdownImagesOf', () => {
  it('lists the images the renderer draws, in order, across blocks', () => {
    const text = [
      'Intro ![one](https://x/1.png)',
      '',
      '- item ![two](https://x/2.png)',
      '',
      '> quoted ![three](https://x/3.png)',
      '',
      '| a | b |',
      '| - | - |',
      '| ![four](https://x/4.png) | c |',
    ].join('\n')
    expect(markdownImagesOf(text)).toEqual([
      { source: 'https://x/1.png', alt: 'one' },
      { source: 'https://x/2.png', alt: 'two' },
      { source: 'https://x/3.png', alt: 'three' },
      { source: 'https://x/4.png', alt: 'four' },
    ])
  })

  it('skips images inside fenced and inline code', () => {
    const text = [
      '```md',
      '![fenced](https://x/f.png)',
      '```',
      'see `![inline](https://x/i.png)`',
    ].join('\n')
    expect(markdownImagesOf(text)).toEqual([])
  })

  it('resolves reference-style images through their definitions', () => {
    const text = [
      'Chart ![chart][c] and ![logo]',
      '',
      '[c]: https://x/chart.png',
      '[logo]: https://x/logo.png',
    ].join('\n')
    expect(markdownImagesOf(text)).toEqual([
      { source: 'https://x/chart.png', alt: 'chart' },
      { source: 'https://x/logo.png', alt: 'logo' },
    ])
  })
})
