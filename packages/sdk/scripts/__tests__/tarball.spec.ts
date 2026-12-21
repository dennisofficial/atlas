import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { packDocs, referencedExamples } from '../pack-docs'

const root = join(import.meta.dir, '../..')
const docs = join(root, 'docs')
const examples = join(root, 'examples')

const GUIDES = [
  'headless.md',
  'tool-view.md',
  'headless-react.md',
  'headless-react-native.md',
  'styled-cards.md',
]
const EXAMPLES = ['headless-react.tsx', 'headless-react-native.tsx']

const pack = async (): Promise<{ dist: string; cleanup: () => void }> => {
  const dist = mkdtempSync(join(tmpdir(), 'atlas-sdk-tarball-'))
  await packDocs({ docs, examples, dist, references: () => [] })
  return { dist, cleanup: () => rmSync(dist, { recursive: true, force: true }) }
}

describe('the packed package', () => {
  test('ships the headless guides beside the pages that link them', async () => {
    const { dist, cleanup } = await pack()
    try {
      const shipped = readdirSync(join(dist, 'docs'))
      for (const name of GUIDES) {
        expect(shipped).toContain(name)
        expect(readFileSync(join(dist, 'docs', name), 'utf8')).toBe(
          readFileSync(join(docs, name), 'utf8'),
        )
      }
    } finally {
      cleanup()
    }
  })

  test('ships the two headless examples the guides link', async () => {
    const { dist, cleanup } = await pack()
    try {
      for (const name of EXAMPLES) {
        expect(readFileSync(join(dist, 'examples', name), 'utf8')).toBe(
          readFileSync(join(examples, name), 'utf8'),
        )
      }
    } finally {
      cleanup()
    }
  })

  test('links each new page from the docs index and each example from a page', () => {
    const index = readFileSync(join(docs, 'README.md'), 'utf8')
    for (const name of GUIDES) expect(index).toContain(`](./${name})`)

    const guides = readdirSync(docs)
      .filter((name) => name.endsWith('.md') && name !== 'README.md')
      .map((name) => readFileSync(join(docs, name), 'utf8'))
    expect(referencedExamples(guides)).toEqual(expect.arrayContaining(EXAMPLES))
  })

  test('points an agent at the installed headless guide', () => {
    const readme = readFileSync(join(root, 'npm-readme.md'), 'utf8')
    expect(readme).toContain('node_modules/@byatlas/agent-sdk/docs/headless.md')
  })
})
