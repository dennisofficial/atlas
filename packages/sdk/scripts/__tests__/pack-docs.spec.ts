import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { agentsInstructions, packDocs, referencedExamples } from '../pack-docs'

describe('referencedExamples', () => {
  test('names each linked example once, sorted', () => {
    const docs = [
      'Copy [`examples/lifecycle.ts`](../examples/lifecycle.ts).',
      'Run [`examples/lifecycle.ts`](../examples/lifecycle.ts) again.',
      'Or [`examples/basic.ts`](../examples/basic.ts).',
      'No link on this line.',
    ]

    expect(referencedExamples(docs)).toEqual(['basic.ts', 'lifecycle.ts'])
  })

  test('ignores a link to the examples directory', () => {
    expect(referencedExamples(['[run an example](../examples/)'])).toEqual([])
  })
})

const setup = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'atlas-pack-docs-'))
  mkdirSync(join(root, 'docs'))
  mkdirSync(join(root, 'examples'))
  mkdirSync(join(root, 'dist'))
  writeFileSync(join(root, 'docs', 'README.md'), '# Guides\n', 'utf8')
  writeFileSync(
    join(root, 'docs', 'durable.md'),
    'See [`examples/lifecycle.ts`](../examples/lifecycle.ts).\n',
    'utf8',
  )
  writeFileSync(join(root, 'examples', 'lifecycle.ts'), 'export const lifecycle = true\n', 'utf8')
  writeFileSync(join(root, 'examples', 'unused.ts'), 'export const unused = true\n', 'utf8')
  return root
}

const pathsOf = (root: string) => ({
  docs: join(root, 'docs'),
  examples: join(root, 'examples'),
  dist: join(root, 'dist'),
  references: () => [
    {
      slug: 'reference',
      title: 'SDK reference',
      markdown: '# SDK reference\n\n## createAgent\n\n```ts\nfunction createAgent(): Agent\n```\n',
    },
  ],
})

describe('packDocs', () => {
  test('copies the canonical docs byte for byte and writes the generated reference', async () => {
    const root = setup()
    try {
      const packed = await packDocs(pathsOf(root))

      expect(packed.docs).toEqual(['README.md', 'durable.md', 'reference.md'])
      expect(readFileSync(join(root, 'dist', 'docs', 'durable.md'), 'utf8')).toBe(
        'See [`examples/lifecycle.ts`](../examples/lifecycle.ts).\n',
      )
      expect(readFileSync(join(root, 'dist', 'docs', 'reference.md'), 'utf8')).toBe(
        '# SDK reference\n\n## createAgent\n\n```ts\nfunction createAgent(): Agent\n```\n',
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('ends a generated reference file with a newline', async () => {
    const root = setup()
    try {
      const paths = pathsOf(root)
      await packDocs({
        ...paths,
        references: () => [
          { slug: 'reference', title: 'SDK reference', markdown: '# SDK reference' },
        ],
      })

      expect(readFileSync(join(root, 'dist', 'docs', 'reference.md'), 'utf8')).toBe(
        '# SDK reference\n',
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('ships only the examples the docs link to', async () => {
    const root = setup()
    try {
      const packed = await packDocs(pathsOf(root))

      expect(packed.examples).toEqual(['lifecycle.ts'])
      expect(readdirSync(join(root, 'dist', 'examples'))).toEqual(['lifecycle.ts'])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('ships the linked cookbook source and fixtures without unrelated files', async () => {
    const root = setup()
    try {
      const source = join(root, 'examples', 'recipe')
      mkdirSync(join(source, 'fixtures'), { recursive: true })
      const names = ['fixtures/event.json', 'fixtures/log.txt', 'main.ts']
      for (const name of [...names, 'other.ts']) writeFileSync(join(source, name), name)
      writeFileSync(
        join(root, 'docs', 'recipe.md'),
        names.map((name) => `[${name}](../examples/recipe/${name})`).join('\n'),
      )
      const packed = await packDocs(pathsOf(root))
      const dist = join(root, 'dist', 'examples', 'recipe')
      expect(packed.examples).toEqual(['lifecycle.ts', ...names.map((name) => `recipe/${name}`)])
      expect(readdirSync(dist).sort()).toEqual(['fixtures', 'main.ts'])
      for (const name of names) expect(readFileSync(join(dist, name), 'utf8')).toBe(name)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('ships a linked .tsx file beside the TypeScript examples', async () => {
    const root = setup()
    try {
      const page = join(root, 'examples', 'web-chat', 'app')
      mkdirSync(page, { recursive: true })
      writeFileSync(join(page, 'page.tsx'), 'export default function Page() {\n  return null\n}\n')
      writeFileSync(
        join(root, 'docs', 'web-chat.md'),
        '[the page](../examples/web-chat/app/page.tsx)\n',
      )

      const packed = await packDocs(pathsOf(root))

      expect(packed.examples).toEqual(['lifecycle.ts', 'web-chat/app/page.tsx'])
      expect(
        readFileSync(join(root, 'dist', 'examples', 'web-chat', 'app', 'page.tsx'), 'utf8'),
      ).toBe('export default function Page() {\n  return null\n}\n')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('fails when a doc links to an example the package does not hold', async () => {
    const root = setup()
    try {
      rmSync(join(root, 'examples', 'lifecycle.ts'))

      expect(packDocs(pathsOf(root))).rejects.toThrow('missing examples: lifecycle.ts')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('writes agent instructions that send a reader to the installed reference', async () => {
    const root = setup()
    try {
      await packDocs(pathsOf(root))

      expect(readFileSync(join(root, 'dist', 'AGENTS.md'), 'utf8')).toBe(agentsInstructions)
      expect(agentsInstructions).toContain('docs/reference.md')
      expect(agentsInstructions).toContain('docs/reference-tools.md')
      expect(agentsInstructions).toContain('docs/README.md')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
