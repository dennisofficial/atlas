import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

import { COPY_FEEDBACK_MS, copyLabelOf } from '../markdown/code-copy'
import {
  HIGHLIGHT_CACHE_LIMIT,
  MAX_HIGHLIGHT_CHARS,
  MAX_HIGHLIGHT_LINES,
  cachedHighlightsOf,
  highlightCacheSize,
  highlightKeyOf,
  shouldHighlight,
} from '../markdown/code-highlight'

const MARKDOWN = join(import.meta.dir, '../markdown')

interface IJsxElement {
  attributes: Map<string, string>
  children: readonly ts.JsxChild[]
}

const jsxElementsOf = ({
  path,
  source,
  tag,
}: {
  path: string
  source: string
  tag: string
}): IJsxElement[] => {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const elements: IJsxElement[] = []
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = node.tagName.getText()
      if (name === tag) {
        const attributes = new Map<string, string>()
        for (const attribute of node.attributes.properties) {
          if (ts.isJsxAttribute(attribute)) {
            attributes.set(attribute.name.getText(), attribute.initializer?.getText() ?? 'true')
          }
        }
        elements.push({
          attributes,
          children: ts.isJsxElement(node.parent) ? node.parent.children : [],
        })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return elements
}

const markdownSource = (name: string): string => readFileSync(join(MARKDOWN, name), 'utf8')

describe('should highlight', () => {
  it('highlights a closed fence once tokens can be trusted', () => {
    expect(shouldHighlight({ closed: true, value: 'const a = 1' })).toBe(true)
  })

  it('leaves a fence that is still streaming as plain text', () => {
    expect(shouldHighlight({ closed: false, value: 'const a = 1' })).toBe(false)
  })

  it('leaves a fence over the size bound as plain text', () => {
    expect(shouldHighlight({ closed: true, value: 'a'.repeat(MAX_HIGHLIGHT_CHARS) })).toBe(true)
    expect(shouldHighlight({ closed: true, value: 'a'.repeat(MAX_HIGHLIGHT_CHARS + 1) })).toBe(
      false,
    )
    expect(shouldHighlight({ closed: true, value: '\n'.repeat(MAX_HIGHLIGHT_LINES) })).toBe(false)
  })
})

describe('highlight cache', () => {
  it('keys by language, scheme and source, so a re-render reuses one result', () => {
    const base = { code: 'const a = 1', language: 'ts', dark: false }

    expect(highlightKeyOf(base)).toBe(highlightKeyOf(base))
    expect(highlightKeyOf(base)).not.toBe(highlightKeyOf({ ...base, dark: true }))
    expect(highlightKeyOf(base)).not.toBe(highlightKeyOf({ ...base, code: 'const b = 1' }))
    expect(highlightKeyOf(base)).not.toBe(highlightKeyOf({ ...base, language: 'python' }))
  })

  it('returns the one pending result for the same fence', () => {
    const request = { code: 'const cached = 1', language: 'ts', dark: false }

    expect(cachedHighlightsOf(request)).toBe(cachedHighlightsOf(request))
  })

  it('keeps at most the cache limit, dropping the oldest fence', async () => {
    for (let index = 0; index < HIGHLIGHT_CACHE_LIMIT + 20; index++) {
      await cachedHighlightsOf({ code: `const a = ${index}`, language: 'ts', dark: false })
    }

    expect(highlightCacheSize()).toBe(HIGHLIGHT_CACHE_LIMIT)
  })
})

describe('copy label', () => {
  it('says Copy code, then Copied code once the copy landed', () => {
    expect(copyLabelOf({ copied: false })).toBe('Copy code')
    expect(copyLabelOf({ copied: true })).toBe('Copied code')
  })

  it('shows the copied state for two seconds', () => {
    expect(COPY_FEEDBACK_MS).toBe(2000)
  })
})

describe('code block wiring', () => {
  const codeBlock = () =>
    jsxElementsOf({
      path: 'code-block.tsx',
      source: markdownSource('code-block.tsx'),
      tag: 'ScrollView',
    })

  it('keeps the code body scrolling sideways without scrolling the transcript to the top', () => {
    const [body] = codeBlock()

    expect(body?.attributes.get('scrollsToTop')).toBe('{false}')
    expect(body?.attributes.get('horizontal')).toBe('true')
  })

  it('selects the one code text, so a long press still copies a native selection', () => {
    const texts = jsxElementsOf({
      path: 'code-block.tsx',
      source: markdownSource('code-block.tsx'),
      tag: 'Text',
    })

    expect(texts.some((text) => text.attributes.get('selectable') === 'true')).toBe(true)
  })

  it('wires the header button to the copy handler and the copy label', () => {
    const [button] = jsxElementsOf({
      path: 'code-block.tsx',
      source: markdownSource('code-block.tsx'),
      tag: 'Button',
    })

    expect(button?.attributes.get('onPress')).toBe('{handleCopy}')
    expect(button?.attributes.get('label')).toContain('copyLabelOf')
  })

  it('keeps the newline between lines a direct child of a text span, so iOS keeps the line breaks', () => {
    const [span] = jsxElementsOf({
      path: 'code-block.tsx',
      source: markdownSource('code-block.tsx'),
      tag: 'TextSpan',
    })

    const newline = span?.children.find((child) => {
      if (!ts.isJsxExpression(child)) {
        return false
      }
      const expression = child.expression?.getText() ?? ''
      return expression.includes('index < tokens.length - 1') && expression.includes("'\\n'")
    })

    expect(newline).toBeDefined()
  })

  it('draws the tokens of the current request, not whatever settled last', () => {
    const source = markdownSource('use-code-highlight.ts')

    expect(source).toContain('tokensForRequest({ result, key })')
    expect(source).toContain('highlightable ? highlightKeyOf({ code, language, dark }) : null')
  })

  it('resets the copy feedback on a new source and disposes it with the block', () => {
    const source = markdownSource('code-block.tsx')

    expect(source).toContain('feedback.setSource(value)')
    expect(source).toContain('return () => feedback.dispose()')
  })

  it('threads the copy handler and the closed flag from markdown into the code block', () => {
    const [element] = jsxElementsOf({
      path: 'markdown.tsx',
      source: markdownSource('markdown.tsx'),
      tag: 'CodeBlock',
    })

    expect(element?.attributes.get('onCopy')).toBe('{onCopyCode}')
    expect(element?.attributes.get('block')).toBe('{block}')
  })
})
