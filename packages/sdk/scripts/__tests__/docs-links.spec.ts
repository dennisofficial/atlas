import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

import { expect, test } from 'bun:test'

const root = join(import.meta.dir, '../..')
const docs = join(root, 'docs')

const markdownFiles = (): readonly string[] => [
  ...readdirSync(docs)
    .filter((name) => name.endsWith('.md'))
    .map((name) => join(docs, name)),
  join(root, 'README.md'),
  join(root, 'npm-readme.md'),
]

const slugOf = (heading: string): string =>
  heading
    .toLowerCase()
    .replace(/[`*_~[\]()]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')

const anchorsOf = (body: string): ReadonlySet<string> =>
  new Set(
    body
      .split('\n')
      .filter((line) => /^#{1,6} /.test(line))
      .map((line) => slugOf(line.replace(/^#{1,6} /, ''))),
  )

const linkPattern = /\]\(([^)\s]+\.md)(#[^)\s]+)?\)/g

test('every Markdown link and anchor in the SDK docs resolves', () => {
  const broken: string[] = []
  for (const file of markdownFiles()) {
    const body = readFileSync(file, 'utf8')
    for (const match of body.matchAll(linkPattern)) {
      const target = match[1]
      const anchor = match[2]?.slice(1)
      if (target === undefined || target.startsWith('http')) continue
      const path = resolve(dirname(file), target)
      if (!path.startsWith(resolve(root))) {
        broken.push(`${relative(root, file)}: ${target} leaves the package`)
        continue
      }
      let targetBody: string
      try {
        targetBody = readFileSync(path, 'utf8')
      } catch {
        broken.push(`${relative(root, file)}: ${target} does not exist`)
        continue
      }
      if (anchor !== undefined && !anchorsOf(targetBody).has(anchor)) {
        broken.push(`${relative(root, file)}: ${target}#${anchor} has no heading`)
      }
    }
  }
  expect(broken).toEqual([])
})
