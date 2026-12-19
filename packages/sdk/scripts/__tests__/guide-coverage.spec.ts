import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { expect, test } from 'bun:test'

import { referencedExamples } from '../pack-docs'
import { sdkReferencePages } from '../reference-entries'

const root = join(import.meta.dir, '../..')
const docs = join(root, 'docs')
const guides = readdirSync(docs)
  .filter((file) => file.endsWith('.md') && file !== 'README.md')
  .map((file) => readFileSync(join(docs, file), 'utf8'))

test('covers every root entry point export in the topic guides or cookbooks, not just the index', () => {
  const prose = guides.join('\n').replace(/^(`{3,})[^\n]*\n[\s\S]*?^\1$/gm, '')
  const names = sdkReferencePages
    .filter((page) => page.source === 'packages/sdk/src/index.ts')
    .flatMap((page) => page.groups)
    .flatMap((group) => group.entries.map((entry) => entry.name))
  expect(names.filter((name) => !prose.includes(`\`${name}\``))).toEqual([])
})

test('links all example sources and fixtures so they ship and enter the consumer smoke test', () => {
  const files = readdirSync(join(root, 'examples'), { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => relative(join(root, 'examples'), join(file.parentPath, file.name)))
  expect(referencedExamples(guides)).toEqual(files.sort())
})
