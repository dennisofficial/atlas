import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, it } from 'bun:test'
import { EColorScheme, semantic } from '@dltech/atlas-ui/tokens'
import { registryItemSchema, registrySchema } from 'shadcn/schema'

import { buildRegistry } from '../build-registry'
import { targetOf } from '../registry/graph'
import { resolveSpecifier } from '../registry/resolve'
import { importSpecifiers, rewriteImports, withUseClient } from '../registry/rewrite'
import { itemOrder } from '../registry/sources'

const BASE = 'https://example.test'
const dir = mkdtempSync(join(tmpdir(), 'atlas-registry-'))
const result = await buildRegistry({ outDir: dir, baseUrl: BASE })

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('rewriteImports', () => {
  it('replaces static, type-only, export-from and dynamic imports', () => {
    const content = [
      "import { a } from 'one'",
      "import type { B } from 'two'",
      "export { c } from 'three'",
      "const lazy = import('four')",
      "const same = 'one'",
    ].join('\n')
    const rewritten = rewriteImports({
      content,
      replacements: new Map([
        ['one', 'uno'],
        ['two', 'dos'],
        ['three', 'tres'],
        ['four', 'cuatro'],
      ]),
    })
    expect(importSpecifiers({ content: rewritten }).sort()).toEqual([
      'cuatro',
      'dos',
      'tres',
      'uno',
    ])
    expect(rewritten).toContain("const same = 'one'")
  })

  it('adds the client directive once', () => {
    expect(withUseClient({ content: 'export const a = 1', filename: 'a.tsx' })).toBe(
      "'use client'\n\nexport const a = 1",
    )
    expect(
      withUseClient({ content: "'use client'\n\nexport const a = 1", filename: 'a.tsx' }),
    ).toBe("'use client'\n\nexport const a = 1")
    expect(withUseClient({ content: 'export const a = 1', filename: 'a.ts' })).toBe(
      'export const a = 1',
    )
  })
})

describe('classify imports', () => {
  const from = join(import.meta.dir, '../../src/tool-output.tsx')

  it('maps stock components, the SDK, the highlighter and utils', () => {
    expect(
      resolveSpecifier({ fromFile: from, specifier: '@dltech/atlas-ui/components/trace' }),
    ).toEqual({
      kind: 'stock',
      name: 'trace',
    })
    expect(
      resolveSpecifier({ fromFile: from, specifier: '@dltech/atlas-tool-view/react' }),
    ).toEqual({
      kind: 'sdk',
      specifier: '@byatlas/agent-sdk/tool-view/react',
    })
    expect(resolveSpecifier({ fromFile: from, specifier: '#lib/highlighter' })).toEqual({
      kind: 'highlighter',
      specifier: '@/lib/highlighter',
    })
    expect(resolveSpecifier({ fromFile: from, specifier: '#lib/utils' })).toEqual({ kind: 'utils' })
  })

  it('fails on an unknown stock component', () => {
    expect(() =>
      resolveSpecifier({ fromFile: from, specifier: '@dltech/atlas-ui/components/nope' }),
    ).toThrow()
  })
})

describe('built registry', () => {
  it('writes every item and the index', () => {
    for (const name of itemOrder) expect(existsSync(join(dir, `${name}.json`))).toBe(true)
    const index = registrySchema.parse(
      JSON.parse(readFileSync(join(dir, 'registry.json'), 'utf8')) as unknown,
    )
    expect(index.items?.map((item) => item.name)).toEqual(itemOrder)
  })

  it('validates each item with the shadcn schema', () => {
    for (const item of result.items) {
      const raw = JSON.parse(readFileSync(join(dir, `${item.name}.json`), 'utf8')) as unknown
      expect(registryItemSchema.safeParse(raw).success).toBe(true)
    }
  })

  it('ships no Atlas specifier or # alias', () => {
    for (const item of result.items) {
      for (const file of item.files) {
        for (const specifier of importSpecifiers({ content: file.content, filename: file.path })) {
          expect(specifier.startsWith('@dltech/')).toBe(false)
          expect(specifier.startsWith('#')).toBe(false)
        }
      }
    }
  })

  it('ships alias-relative targets for every file', () => {
    const targets = result.items.flatMap((item) => item.files.map((file) => file.target))
    expect(targets).toContain('@components/atlas/tool-call.tsx')
    expect(targets).toContain('@lib/atlas/call-kind.ts')
    for (const target of targets) {
      expect(/^@(components|lib)\//.test(target)).toBe(true)
    }
  })

  it('maps a project-relative path to its target alias', () => {
    expect(targetOf('components/atlas/tool-call.tsx')).toBe('@components/atlas/tool-call.tsx')
    expect(targetOf('lib/atlas/diff-lines.ts')).toBe('@lib/atlas/diff-lines.ts')
    expect(() => targetOf('atlas/unknown.ts')).toThrow()
  })

  it('traces every shipped file to a repo source file', () => {
    expect(result.sources.size).toBe(
      result.items.reduce((count, item) => count + item.files.length, 0),
    )
    for (const item of result.items) {
      for (const file of item.files) {
        const source = result.sources.get(file.path)
        expect(source).toBeDefined()
        expect(existsSync(source ?? '')).toBe(true)
      }
    }
  })

  it('names a full URL for every Atlas item dependency', () => {
    for (const item of result.items) {
      for (const dependency of item.registryDependencies) {
        if (dependency.startsWith('http')) expect(dependency.startsWith(`${BASE}/r/`)).toBe(true)
      }
    }
    const toolCall = result.items.find((item) => item.name === 'tool-call')
    expect(toolCall?.registryDependencies).toContain(`${BASE}/r/confirmation.json`)
    expect(toolCall?.dependencies).toContain('@byatlas/agent-sdk@^0.33.1')
  })

  it('ships the theme tokens that Tailwind needs for the diff colours', () => {
    const toolCall = result.items.find((item) => item.name === 'tool-call')
    expect(toolCall?.cssVars.theme['--color-diff-add']).toBe('var(--diff-add)')
    expect(toolCall?.cssVars.light['diff-add']).toBeDefined()
    expect(toolCall?.cssVars.dark['diff-add']).not.toBe(toolCall?.cssVars.light['diff-add'])
  })

  it('maps the Atlas light values to :root and the Atlas dark values to .dark', () => {
    for (const item of result.items) {
      expect(item.cssVars.light['diff-add']).toBe(semantic[EColorScheme.Light].diffAdd)
      expect(item.cssVars.dark['diff-add']).toBe(semantic[EColorScheme.Dark].diffAdd)
    }
  })
})
