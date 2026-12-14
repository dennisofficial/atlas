import { describe, expect, it } from 'bun:test'

import { speechSegmentsOf } from '@dltech/atlas-core'

import { rehypeSpeechSentences } from '../rehype-speech-sentences'

type Inline = { text: string; tag?: 'strong' | 'em' | 'code' | 'link' }

type Block =
  | { kind: 'heading'; depth: number; inline: Inline[] }
  | { kind: 'paragraph'; inline: Inline[] }
  | { kind: 'list'; items: { inline: Inline[]; nested?: Inline[] }[] }
  | { kind: 'code'; language: string; lines: string[] }
  | { kind: 'table'; rows: string[][] }
  | { kind: 'quote'; inline: Inline[] }

const BLOCKS: Block[] = [
  { kind: 'heading', depth: 2, inline: [{ text: 'Tunnel fix' }] },
  {
    kind: 'paragraph',
    inline: [
      { text: 'The tunnel ' },
      { text: 'dropped', tag: 'strong' },
      { text: ' because the pod slept. ' },
      { text: 'The wake path ran a second tunnel.' },
    ],
  },
  {
    kind: 'list',
    items: [
      {
        inline: [
          { text: 'Run ' },
          { text: 'supervisor.stop', tag: 'code' },
          { text: ' and wait for the exit. ' },
          { text: 'The health check was wrong.' },
        ],
        nested: [{ text: 'Nested items keep their own sentence.' }],
      },
      { inline: [{ text: 'The wake path skipped cleanup.' }] },
    ],
  },
  { kind: 'code', language: 'ts', lines: ['const tunnel = await start(config)', 'await wait()'] },
  { kind: 'code', language: 'mermaid', lines: ['graph TD; A-->B'] },
  {
    kind: 'table',
    rows: [
      ['name', 'state'],
      ['tunnel', 'stale'],
    ],
  },
  { kind: 'quote', inline: [{ text: 'Quoted ' }, { text: 'text', tag: 'em' }, { text: ' here.' }] },
  {
    kind: 'paragraph',
    inline: [
      { text: 'Do you want ' },
      { text: 'the pull request', tag: 'link' },
      { text: ', or the live test?' },
    ],
  },
]

const markdownInlineOf = (inline: Inline[]): string =>
  inline
    .map((piece) => {
      if (piece.tag === 'strong') return `**${piece.text}**`
      if (piece.tag === 'em') return `*${piece.text}*`
      if (piece.tag === 'code') return `\`${piece.text}\``
      if (piece.tag === 'link') return `[${piece.text}](https://example.com)`
      return piece.text
    })
    .join('')

const markdownOf = (): string =>
  BLOCKS.map((block) => {
    if (block.kind === 'heading')
      return `${'#'.repeat(block.depth)} ${markdownInlineOf(block.inline)}`
    if (block.kind === 'paragraph') return markdownInlineOf(block.inline)
    if (block.kind === 'list')
      return block.items
        .map((item) => {
          const own = `- ${markdownInlineOf(item.inline)}`
          const nested = item.nested === undefined ? '' : `\n  - ${markdownInlineOf(item.nested)}`
          return own + nested
        })
        .join('\n')
    if (block.kind === 'code') return [`\`\`\`${block.language}`, ...block.lines, '```'].join('\n')
    if (block.kind === 'table')
      return [
        `| ${block.rows[0]?.join(' | ') ?? ''} |`,
        `| ${block.rows[0]?.map(() => '---').join(' | ') ?? ''} |`,
        `| ${block.rows[1]?.join(' | ') ?? ''} |`,
      ].join('\n')
    return `> ${markdownInlineOf(block.inline)}`
  }).join('\n\n')

interface INode {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: INode[]
}

const h = (tagName: string, children: INode[], properties?: Record<string, unknown>): INode => ({
  type: 'element',
  tagName,
  ...(properties === undefined ? {} : { properties }),
  children,
})

const t = (value: string): INode => ({ type: 'text', value })

const inlineNodes = (inline: Inline[]): INode[] =>
  inline.map((piece) => {
    if (piece.tag === 'strong') return h('strong', [t(piece.text)])
    if (piece.tag === 'em') return h('em', [t(piece.text)])
    if (piece.tag === 'code') return h('code', [t(piece.text)])
    if (piece.tag === 'link') return h('a', [t(piece.text)], { href: 'https://example.com' })
    return t(piece.text)
  })

const hastOf = (): INode => ({
  type: 'root',
  children: BLOCKS.map((block) => {
    if (block.kind === 'heading') return h(`h${block.depth}`, inlineNodes(block.inline))
    if (block.kind === 'paragraph') return h('p', inlineNodes(block.inline))
    if (block.kind === 'list')
      return h(
        'ul',
        block.items.map((item) =>
          h(
            'li',
            item.nested === undefined
              ? inlineNodes(item.inline)
              : [...inlineNodes(item.inline), h('ul', [h('li', inlineNodes(item.nested))])],
          ),
        ),
      )
    if (block.kind === 'code')
      return h('pre', [
        h('code', [t(block.lines.join('\n'))], { className: [`language-${block.language}`] }),
      ])
    if (block.kind === 'table')
      return h('table', [
        h('thead', [
          h(
            'tr',
            (block.rows[0] ?? []).map((cell) => h('th', [t(cell)])),
          ),
        ]),
        h('tbody', [
          h(
            'tr',
            (block.rows[1] ?? []).map((cell) => h('td', [t(cell)])),
          ),
        ]),
      ])
    return h('blockquote', [h('p', inlineNodes(block.inline))])
  }),
})

const keysOf = (node: INode, out: string[] = []): string[] => {
  const key = node.properties?.['data-speech-key']
  if (typeof key === 'string') {
    if (out[out.length - 1] !== key) out.push(key)
    return out
  }
  for (const child of node.children ?? []) keysOf(child, out)
  return out
}

const KIND_OF_TAG: Record<string, string | undefined> = {}

describe('rehypeSpeechSentences', () => {
  it('produces the same keys, in the same order, as the core segmenter', () => {
    const tree = hastOf()
    const transform = rehypeSpeechSentences() as () => (input: unknown) => void
    transform()(tree)

    const expected = speechSegmentsOf(markdownOf()).map((segment) => segment.key)
    expect(keysOf(tree)).toEqual(expected)
  })

  it('wraps each sentence in a span with its kind, splitting across inline elements', () => {
    const tree = hastOf()
    const transform = rehypeSpeechSentences() as () => (input: unknown) => void
    transform()(tree)
    const paragraph = (tree.children ?? [])[1] as INode
    const keys = (paragraph.children ?? [])
      .map((child) => child.properties?.['data-speech-key'])
      .filter((key) => typeof key === 'string')
    expect(keys).toEqual([
      's:the tunnel dropped because the pod slept.#0',
      's:the tunnel dropped because the pod slept.#0',
      's:the wake path ran a second tunnel.#0',
    ])
    const first = paragraph.children?.[0]
    const strong = paragraph.children?.find((child) => child.tagName === 'strong')
    expect(first?.properties?.['data-speech-key']).toBe(
      's:the tunnel dropped because the pod slept.#0',
    )
    expect(strong?.children?.[0]?.properties?.['data-speech-key']).toBe(
      's:the tunnel dropped because the pod slept.#0',
    )
    expect(first?.properties?.['data-speech-kind']).toBe('prose')
  })

  it('keeps a code, diagram and table block keyed as one skipped segment each', () => {
    const tree = hastOf()
    const transform = rehypeSpeechSentences() as () => (input: unknown) => void
    transform()(tree)
    const kinds = keysOf(tree)
      .filter((key) => !key.startsWith('s:'))
      .map((key) => key.split('#')[0])
    expect(kinds).toEqual(['code', 'diagram', 'table'])
    expect(KIND_OF_TAG).toEqual({})
  })

  it('uses one keyer per message so a repeated sentence gets #0 then #1', () => {
    const tree: INode = {
      type: 'root',
      children: [h('p', [t('Hello.')]), h('p', [t('Hello.')])],
    }
    const transform = rehypeSpeechSentences() as () => (input: unknown) => void
    transform()(tree)

    const expected = speechSegmentsOf('Hello.\n\nHello.').map((segment) => segment.key)
    expect(keysOf(tree)).toEqual(expected)
    expect(keysOf(tree)).toEqual(['s:hello.#0', 's:hello.#1'])
  })

  it('maps normalized sentence offsets back to raw hast text across soft wraps and inline elements', () => {
    const markdown = 'One two\nthree four. Five  six **seven** eight.'
    const tree: INode = {
      type: 'root',
      children: [
        h('p', [t('One two\nthree four. Five  six '), h('strong', [t('seven')]), t(' eight.')]),
      ],
    }
    const transform = rehypeSpeechSentences() as () => (input: unknown) => void
    transform()(tree)

    const expected = speechSegmentsOf(markdown).map((segment) => segment.key)
    expect(keysOf(tree)).toEqual(expected)
  })
})
