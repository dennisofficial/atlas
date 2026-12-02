import { describe, expect, test } from 'bun:test'

import { EMdLinkTarget, isMdLinkHref, mdLinkTargetOf, pressMdLink } from '../markdown/link-press'
import { EMdBlock, EMdSpan, type MdSpan, parseMarkdown } from '../markdown/parse'

const text = (value: string) => ({ type: EMdSpan.Text, value }) as const

const link = (href: string, label: string): MdSpan => ({
  type: EMdSpan.Link,
  href,
  children: [{ type: EMdSpan.Text, value: label }],
})

const spansOf = (source: string): MdSpan[] => {
  const [block] = parseMarkdown(source)
  return block?.type === EMdBlock.Paragraph ? block.spans : []
}

const LOCAL_HREFS = [
  '/atlas/home/context/artifacts/shot.png',
  '$ATLAS_CONTEXT_DIR/artifacts/shot.png',
  '../evidence/audit.json',
  './evidence/audit.json',
  'evidence/audit.json',
  '/tmp/my%20file.png',
  '/atlas/home/./context/../context/artifacts/shot.png',
]

describe('local link hrefs', () => {
  for (const href of LOCAL_HREFS) {
    test(`keeps ${href} as a link with its raw href`, () => {
      expect(spansOf(`see [shot](${href})`)).toEqual([text('see '), link(href, 'shot')])
    })
  }

  test('keeps a formatted label and a link title', () => {
    expect(spansOf('[**shot**](/tmp/a.png "the shot")')).toEqual([
      {
        type: EMdSpan.Link,
        href: '/tmp/a.png',
        children: [{ type: EMdSpan.Strong, children: [text('shot')] }],
      },
    ])
  })

  test('a local path links in a list, a table, a quote and a heading', () => {
    expect(parseMarkdown('- [shot](/tmp/a.png)')).toEqual([
      {
        type: EMdBlock.List,
        ordered: false,
        items: [{ depth: 0, marker: '•', spans: [link('/tmp/a.png', 'shot')] }],
      },
    ])
    expect(parseMarkdown('| a |\n|---|\n| [shot](/tmp/a.png) |')).toEqual([
      { type: EMdBlock.Table, header: [[text('a')]], rows: [[[link('/tmp/a.png', 'shot')]]] },
    ])
    expect(parseMarkdown('> [shot](/tmp/a.png)')).toEqual([
      {
        type: EMdBlock.Quote,
        blocks: [{ type: EMdBlock.Paragraph, spans: [link('/tmp/a.png', 'shot')] }],
      },
    ])
    expect(parseMarkdown('# [shot](/tmp/a.png)')).toEqual([
      { type: EMdBlock.Heading, level: 1, spans: [link('/tmp/a.png', 'shot')] },
    ])
  })

  test('a bare path stays plain text', () => {
    expect(spansOf('see /tmp/a.png now')).toEqual([text('see /tmp/a.png now')])
  })
})

describe('hrefs that stay inert', () => {
  const INERT = [
    'javascript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'file:///etc/passwd',
    '//example.com/a.png',
    '#section',
    '',
  ]

  for (const href of INERT) {
    test(`${href || 'an empty href'} falls back to plain text`, () => {
      expect(spansOf(`[shot](${href})`)).toEqual([text('shot')])
    })
  }

  test('external schemes stay links', () => {
    expect(spansOf('[a](https://x.dev) [b](mailto:dev@byatlas.io) [c](tel:+15550100)')).toEqual([
      link('https://x.dev', 'a'),
      text(' '),
      link('mailto:dev@byatlas.io', 'b'),
      text(' '),
      link('tel:+15550100', 'c'),
    ])
  })
})

describe('mdLinkTargetOf', () => {
  test('separates external, local and inert hrefs', () => {
    expect(mdLinkTargetOf('https://x.dev/a')).toBe(EMdLinkTarget.External)
    expect(mdLinkTargetOf('mailto:dev@byatlas.io')).toBe(EMdLinkTarget.External)
    expect(mdLinkTargetOf('/atlas/home/context/artifacts/shot.png')).toBe(EMdLinkTarget.Local)
    expect(mdLinkTargetOf('../evidence/audit.json')).toBe(EMdLinkTarget.Local)
    expect(mdLinkTargetOf('javascript:alert(1)')).toBe(EMdLinkTarget.Inert)
    expect(mdLinkTargetOf('//example.com/a.png')).toBe(EMdLinkTarget.Inert)
    expect(mdLinkTargetOf('#section')).toBe(EMdLinkTarget.Inert)
    expect(mdLinkTargetOf('')).toBe(EMdLinkTarget.Inert)
    expect(isMdLinkHref('/tmp/a.png')).toBe(true)
    expect(isMdLinkHref('file:///tmp/a.png')).toBe(false)
  })
})

describe('pressMdLink', () => {
  const press = ({
    href,
    onLinkPress,
  }: {
    href: string
    onLinkPress?: (href: string) => boolean
  }) => {
    const handed: string[] = []
    const opened: string[] = []
    const handler =
      onLinkPress === undefined
        ? undefined
        : (value: string) => {
            handed.push(value)
            return onLinkPress(value)
          }
    const handled = pressMdLink({
      href,
      onLinkPress: handler,
      openExternal: (value) => opened.push(value),
    })
    return { handled, handed, opened }
  }

  test('the host sees the exact raw href and consumes the press', () => {
    const href = '/tmp/my%20file.png'
    expect(press({ href, onLinkPress: (value) => value === href }).opened).toEqual([])
    expect(press({ href, onLinkPress: () => true })).toEqual({
      handled: true,
      handed: [href],
      opened: [],
    })
  })

  test('a local path never reaches the system opener', () => {
    const href = '/atlas/home/context/artifacts/shot.png'
    expect(press({ href, onLinkPress: () => false })).toEqual({
      handled: false,
      handed: [href],
      opened: [],
    })
    expect(press({ href })).toEqual({ handled: false, handed: [], opened: [] })
  })

  test('an external link opens when the host does not consume it', () => {
    const href = 'https://x.dev/a'
    expect(press({ href })).toEqual({ handled: true, handed: [], opened: [href] })
    expect(press({ href, onLinkPress: () => false })).toEqual({
      handled: true,
      handed: [href],
      opened: [href],
    })
    expect(press({ href, onLinkPress: () => true }).opened).toEqual([])
    expect(press({ href: 'mailto:dev@byatlas.io', onLinkPress: () => false }).opened).toEqual([
      'mailto:dev@byatlas.io',
    ])
    expect(press({ href: 'tel:+15550100', onLinkPress: () => false }).opened).toEqual([
      'tel:+15550100',
    ])
  })

  test('an inert href is never handed over or opened', () => {
    for (const href of ['javascript:alert(1)', 'file:///etc/passwd', '//example.com/a.png', '']) {
      expect(press({ href, onLinkPress: () => true })).toEqual({
        handled: false,
        handed: [],
        opened: [],
      })
    }
  })
})
